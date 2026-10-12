"""The Wyoming island's riders: his family's trail ride along the river bend, as a skinned horse and its riders and
the trail they walk.

    pipeline/.venv/bin/python -m pipeline.wyoming_riders [--path-only | --model-only] [--debug <folder>]

Reads   pipeline/terrain_cache/source/sketchfab/horse-henry7/model.glb   ("Horse" by Henry S (henry_7 on Sketchfab),
        CC BY 4.0, https://sketchfab.com/3d-models/a6f860e43e364619bccb174a1ac7d0c9: a rigged horse with a western
        saddle, a bridle and 28 clips; a downloaded file, read here as data only)
        site/public/_islands/wyoming/bend/ (bed.bin, wet.png, gravel.png, bank.png, trees.bin: the bend's sheets)
Writes  site/public/_islands/wyoming/riders.bin   a binary glTF (named .bin so the folder's ignore rule keeps it out of
                                                  git; about 1.5 MB): the horse, its tack and a rider, one skeleton,
                                                  the walk clip, WebP textures
        site/src/islands/wyoming/data/riders.json the trail: points in the gate's frame (east, north), its length, the
                                                  clip's stride (wyoming/riders.ts reads both)

THE MODEL (Blender, run in the background by this file; `blender -b --python pipeline/wyoming_riders.py -- model`):
1. The horse's own meshes are kept but its horseshoes and corneas (a few pixels at most on the island); the walk
   ("Skeleton|Walk", one second, 24 frames, in place) is the only clip kept.
2. The mane and tail, the saddle and the bridle are decimated to about 40% (they are tens of pixels on the island);
   the body keeps its form at 75%.
3. The coat. The model's painted coat is a chestnut tobiano paint; the family's horses were a buckskin, a bay, a dark
   bay, a black and a paint (his frames of 9 and 11 August 2025). The body's texture is turned into what the shader
   needs to paint any of them (riders.ts): R the hair's fine light and dark with the paint's broad colour divided out
   (each of the paint's two colours over a blur of its own, so no halo at a patch's edge), G the paint's white, B the
   pink of the bare skin on its white muzzle. The mane and tail keep their strands as an alpha.
4. The rider: a seated figure made of simple solids (hips, torso, arms to the reins, head, a cowboy hat as a mesh of
   its own) at an adult's seated proportions (a sitting height of 0.88 m over the saddle), set in the saddle's seat
   and skinned rigidly to the saddle's bone, the lower legs and boots to the stirrups' bones, so the rider rides
   the horse's back and the stirrups. COLOR_0's red is the part (kind / 8: 0 skin, 1 shirt, 2 jeans, 3 boots, 4 hat,
   5 hair, 6 vest) for the shader to dress each rider.
5. asset.extras: the metres per model unit (withers set to 1.52 m, a 15-hand ranch horse), the clip's stride (the
   hind hooves' backward speed while planted, in metres per clip second), the seat's height.

THE TRAIL (numpy, scikit-image; round seven, Jack, October 12, put the riders on the bank's top edge, where they really rode, off the sand): the least-cost walk along the top of the bend's outer bank, from the
north edge south along the east bluff's crest, behind his cover's vantage (bend.json pose: the file passes at the
camera's back, as he says the vantage was where they stopped or rode), round the outside of the bend to where the
crest would come into the cover's last frame, then off the crest south across the sage flat to the south edge. The
terrace is the ground over TERRACE_UP joined to the vantage; the bank's lip is the edge of that terrace or a slope over
25 degrees within 25 m of it; the trail keeps SETBACK_MIN or more back from the lip and prefers SETBACK_LO to
SETBACK_HI (a wrangler keeps a file a few metres off the edge), keeps 2 m from a cottonwood's trunk and outside a
spruce's, willow's or shrub's crown plus 0.8 m (trees.bin), under 18 degrees of slope, and out of the cover's last
frame (its 70.6 degrees across at the window's aspect) by FRAME_MARGIN degrees. Smoothed along its length (a 3 m
Gaussian), resampled at 2 m and carried 34 m straight out past each edge, square to it, so the file walks in and out
through the slab's faces.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "pipeline/terrain_cache/source/sketchfab/horse-henry7/model.glb"
BEND = ROOT / "site/public/_islands/wyoming/bend"
OUT_BIN = ROOT / "site/public/_islands/wyoming/riders.bin"
OUT_JSON = ROOT / "site/src/islands/wyoming/data/riders.json"
BLENDER = "/opt/homebrew/bin/blender"

WITHERS_M = 1.52
CUT = {"west": -2130.0, "east": -1430.0, "south": 1080.0, "north": 1780.0}


# ---------------------------------------------------------------------------------------------------- the trail
# his cover's vantage (bend.json pose: east, north, the optical axis' heading) and the last frame's half-width at the
# window's aspect (2000 x 1200: 70.6 degrees across); the trail keeps out of that wedge by FRAME_MARGIN degrees
COVER = (-1630.0, 1378.0, 269.125)
FRAME_HALF = 35.3
FRAME_MARGIN = 7.0
# metres: the terrace is the ground above this (the sage flat stands 9 to 15 m over the water, -43; the floodplain
# and the bar inside the bend 1 to 2 m)
TERRACE_UP = -38.5
# metres back from the bank's lip: the least, and the band the file keeps
SETBACK_MIN, SETBACK_LO, SETBACK_HI = 3.5, 4.5, 7.5


def trail(debug: Path | None) -> dict:
    import numpy as np
    from PIL import Image
    from scipy import ndimage
    from skimage.graph import route_through_array

    W0, S0, C, N = -2150.0, 1060.0, 0.5, 1481
    gj = json.loads((BEND / "bed.json").read_text())
    g = np.fromfile(BEND / "bed.bin", dtype="<u2").reshape(N, N).astype(np.float32) * float(gj["step_m"]) + float(gj["min_m"])

    def png(n: str) -> np.ndarray:
        return np.asarray(Image.open(BEND / f"{n}.png").convert("L"), dtype=np.float32) / 255

    # arrays are [j = east, i = north] at 0.5 m; work at 1 m
    sl = (slice(0, N, 2), slice(0, N, 2))
    h = g[sl]
    wet = png("wet")[sl] > 0.1
    E = W0 + np.arange(h.shape[0]) * 1.0
    Nn = S0 + np.arange(h.shape[1]) * 1.0
    dwater = ndimage.distance_transform_edt(~wet)
    ge, gn = np.gradient(ndimage.gaussian_filter(h, 1.0), 1.0)
    slope = np.degrees(np.arctan(np.hypot(ge, gn)))

    def cell(e: float, n: float) -> tuple[int, int]:
        return int(round(e - W0)), int(round(n - S0))

    # the terrace: the ground over TERRACE_UP joined to his vantage; the lip: off the terrace, or a slope over 25 degrees
    # within 25 m of it (the bank's face to its top); the set-back: metres from the lip
    lab, _ = ndimage.label(h > TERRACE_UP)
    terrace = lab == lab[cell(COVER[0], COVER[1])]
    off = ~terrace
    near_off = ndimage.distance_transform_edt(terrace) < 25
    lip = off | ((slope > 25) & near_off)
    setback = ndimage.distance_transform_edt(~lip)
    t = np.fromfile(BEND / "trees.bin", dtype="<f4").reshape(-1, 13)
    jj, ii = np.meshgrid(np.arange(h.shape[0]), np.arange(h.shape[1]), indexing="ij")
    crown = np.zeros_like(off)
    for r in t:
        # a cottonwood's crown is high (a rider passes under its edge), so only its trunk is kept clear by 2 m;
        # spruce, willow and shrub keep their branches to the ground: their whole crown and 0.8 m more
        cj, ci = (r[0] - W0), (r[1] - S0)
        rad = 2.0 if int(r[6]) == 1 else float(r[4]) + 0.8
        j0, j1 = int(max(0, cj - rad - 1)), int(min(h.shape[0], cj + rad + 2))
        i0, i1 = int(max(0, ci - rad - 1)), int(min(h.shape[1], ci + rad + 2))
        if j0 >= j1 or i0 >= i1:
            continue
        crown[j0:j1, i0:i1] |= (jj[j0:j1, i0:i1] - cj) ** 2 + (ii[j0:j1, i0:i1] - ci) ** 2 <= rad * rad
    # the cover's last frame: the wedge its camera sees (bearing from the vantage within the half-width and margin)
    brg = (np.degrees(np.arctan2(E[:, None] - COVER[0], Nn[None, :] - COVER[1])) + 360) % 360
    off_axis = np.abs(((brg - COVER[2]) + 180) % 360 - 180)
    in_frame = (off_axis < FRAME_HALF + FRAME_MARGIN) & (np.hypot(E[:, None] - COVER[0], Nn[None, :] - COVER[1]) > 1.0)
    blocked = off | (setback < SETBACK_MIN) | crown | (slope > 18) | in_frame
    band = np.clip(np.maximum(SETBACK_LO - setback, setback - SETBACK_HI), 0, None)
    crest_cost = np.where(blocked, 1e5, 1.0 + band ** 2 * 0.25)
    open_cost = np.where(blocked, 1e5, 1.0)

    def settle(cost: np.ndarray, e: float, n: float, r: int = 12) -> tuple[int, int]:
        j, i = cell(e, n)
        sub = cost[j - r:j + r + 1, i - r:i + r + 1]
        k = np.unravel_index(np.argmin(sub), sub.shape)
        return j - r + int(k[0]), i - r + int(k[1])

    # the legs: in at the north edge on the east bluff's crest, south along it behind his vantage (the camera looks
    # west over the river, the file passes at its back), round the bend's outside to where the crest would enter the
    # cover's frame, then off the crest south across the sage flat and out through the south edge (toward the ranch)
    behind = settle(crest_cost, COVER[0] + 5.5, COVER[1], 3)
    turn = settle(crest_cost, -1772, 1238, 10)
    legs = [(crest_cost, settle(crest_cost, -1588, CUT["north"] - 3, 4), behind), (crest_cost, behind, turn),
            (open_cost, turn, settle(open_cost, -1772, CUT["south"] + 3, 4))]
    path: list[tuple[int, int]] = []
    for cost, a, b in legs:
        p, _ = route_through_array(cost, a, b, fully_connected=True, geometric=True)
        path.extend(p if not path else p[1:])
    P = np.array([(E[j], Nn[i]) for j, i in path], dtype=np.float64)
    # smooth along the length and resample at 2 m
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    s = np.arange(0, seg[-1], 1.0)
    Q = np.c_[np.interp(s, seg, P[:, 0]), np.interp(s, seg, P[:, 1])]
    Q = np.c_[ndimage.gaussian_filter1d(Q[:, 0], 3, mode="nearest"), ndimage.gaussian_filter1d(Q[:, 1], 3, mode="nearest")]
    seg = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]
    s = np.arange(0, seg[-1], 2.0)
    Q = np.c_[np.interp(s, seg, Q[:, 0]), np.interp(s, seg, Q[:, 1])]
    # carried straight out past each edge, square to its face (north in, south out)
    def out(a: np.ndarray, d: tuple[float, float]) -> np.ndarray:
        return np.array([a + np.array(d) * k for k in range(2, 36, 2)])
    Q = np.r_[out(Q[0], (0.0, 1.0))[::-1], Q, out(Q[-1], (0.0, -1.0))]
    # checks on the smoothed trail (inside the cut)
    inside = (Q[:, 0] > CUT["west"]) & (Q[:, 0] < CUT["east"]) & (Q[:, 1] > CUT["south"]) & (Q[:, 1] < CUT["north"])
    qj = np.clip(np.round(Q[:, 0] - W0).astype(int), 0, h.shape[0] - 1)
    qi = np.clip(np.round(Q[:, 1] - S0).astype(int), 0, h.shape[1] - 1)
    on_crest = inside & (setback[qj, qi] < 15)
    dcrown, dtrunk = [], []
    low = t[t[:, 6] != 1]
    for e, n in Q[inside]:
        dcrown.append((np.hypot(low[:, 0] - e, low[:, 1] - n) - low[:, 4]).min())
        dtrunk.append(np.hypot(t[:, 0] - e, t[:, 1] - n).min())
    qa = np.abs(((np.degrees(np.arctan2(Q[:, 0] - COVER[0], Q[:, 1] - COVER[1])) - COVER[2]) + 180) % 360 - 180)
    L = float(np.sum(np.hypot(*np.diff(Q, axis=0).T)))
    checks = {
        "setback_m_min": round(float(setback[qj, qi][inside].min()), 2),
        "setback_m_p50_on_crest": round(float(np.median(setback[qj, qi][on_crest])), 2),
        "crest_length_m": round(float(on_crest.sum() * 2.0), 1),
        "water_m_min": round(float(dwater[qj, qi][inside].min()), 2), "low_crown_edge_m_min": round(float(min(dcrown)), 2),
        "trunk_m_min": round(float(min(dtrunk)), 2), "slope_deg_max": round(float(slope[qj, qi][inside].max()), 1),
        "cover_eye_m_min": round(float(np.hypot(Q[:, 0] - COVER[0], Q[:, 1] - COVER[1]).min()), 2),
        "cover_frame_off_axis_deg_min": round(float(qa[inside].min()), 1),
        "length_m": round(L, 1), "inside_length_m": round(float(inside.sum() * 2.0), 1),
    }
    print("trail", checks)
    if debug:
        debug.mkdir(parents=True, exist_ok=True)
        (debug / "trail.json").write_text(json.dumps({"points": Q.tolist(), "marks": [[E[j], Nn[i]] for _, a, b in legs for j, i in (a, b)]}))
        np.save(debug / "setback.npy", setback.astype(np.float32))
    return {"points": [[round(float(e), 2), round(float(n), 2)] for e, n in Q], "checks": checks}


# ---------------------------------------------------------------------------------------------------- the model
def model() -> None:  # runs inside Blender
    import bmesh
    import bpy
    import mathutils
    import numpy as np

    bpy.ops.wm.read_factory_settings(use_empty=True)
    # (the importer's guessed bind pose throws the mane's cards about: the file's own inverse bind matrices hold it)
    bpy.ops.import_scene.gltf(filepath=str(SRC), guess_original_bind_pose=False)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    by = {}
    for o in meshes:
        mat = o.data.materials[0].name if o.data.materials else ""
        if mat in ("Horseshoe", "Cornea") or not mat:
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        key = {"Horse": "horse", "Hair": "hair"}.get(mat) or ("saddle" if len(o.data.vertices) > 3000 else "bridle")
        o.name = key
        o.data.name = key
        by[key] = o
    for a in list(bpy.data.actions):
        if a.name != "Skeleton|Walk":
            bpy.data.actions.remove(a)
    walk = bpy.data.actions["Skeleton|Walk"]
    walk.name = "walk"
    arm.animation_data.action = walk
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 0, 24

    # ---- measures on the walk's first frame (model units; Blender: -y forward, +z up, +x the horse's left). The rig's
    # rest pose is not a standing horse (its skin is bound far off and at another scale), so the rider is built here,
    # on the posed horse, and carried back into the bind pose by each bone's own deformation on this frame (bind()).
    scene.frame_set(0)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()

    def posed(o):
        e = o.evaluated_get(dg)
        m = e.to_mesh()
        P = np.array([tuple(o.matrix_world @ v.co) for v in m.vertices])
        e.to_mesh_clear()
        return P

    body = posed(by["horse"])
    sad = posed(by["saddle"])
    # the withers: the body's top over the last spine joint before the neck
    names = [b.name for b in arm.data.bones]
    wb = arm.matrix_world @ arm.pose.bones[next(n for n in names if n.startswith("BN_Spine_03"))].head
    band = body[(np.abs(body[:, 1] - wb.y) < 0.8) & (np.abs(body[:, 0]) < 1.0)]
    withers_u = float(band[:, 2].max())
    unit = WITHERS_M / withers_u
    # the seat: the saddle's top profile along its middle, its lowest point between the horn and the cantle
    mid = sad[np.abs(sad[:, 0]) < 0.5]
    ys = np.linspace(mid[:, 1].min(), mid[:, 1].max(), 40)
    prof = []
    for a, b in zip(ys, ys[1:]):
        m = mid[(mid[:, 1] >= a) & (mid[:, 1] < b)]
        prof.append(((a + b) / 2, m[:, 2].max() if len(m) else -1))
    prof = np.array([p for p in prof if p[1] > -1])
    core = prof[(prof[:, 0] > ys[0] + (ys[-1] - ys[0]) * 0.25) & (prof[:, 0] < ys[0] + (ys[-1] - ys[0]) * 0.75)]
    seat_y, seat_z = core[np.argmin(core[:, 1])]
    # the barrel's half-width under the seat (where the thighs lie)
    ring = body[np.abs(body[:, 1] - seat_y) < 1.0]
    half_w = float(np.abs(ring[:, 0]).max())
    # the stride: the hind hooves' backward speed while planted (metres per clip second)
    names = [b.name for b in arm.data.bones]
    stir = {s: next(n for n in names if n.startswith(f"BN_{s}_Stirrup") and "end" not in n) for s in ("L", "R")}
    stir_at = {s: arm.matrix_world @ arm.pose.bones[b].head for s, b in stir.items()}
    stir_tail = {s: arm.matrix_world @ arm.pose.bones[b].tail for s, b in stir.items()}
    hinds = [n for n in names if n.startswith(("BN_L_Toe_2", "BN_R_Toe_2")) and "_0_" not in n]
    vs = []
    for hname in hinds:
        tr = []
        for k in range(49):
            f = 24 * k / 48
            scene.frame_set(int(f), subframe=f - int(f))
            tr.append(tuple(arm.matrix_world @ arm.pose.bones[hname].head))
        tr = np.array(tr)
        st = tr[:, 2] < tr[:, 2].min() + 0.25
        vs.append(float(np.median(np.gradient(tr[:, 1])[st] * 48)))
    stride_ups = float(np.mean(vs))
    scene.frame_set(0)
    # the bones the saddle and the stirrups ride
    def main_group(o, name_filter=None):
        tot = {}
        for v in o.data.vertices:
            for gr in v.groups:
                nm = o.vertex_groups[gr.group].name
                if name_filter and not name_filter(nm):
                    continue
                tot[nm] = tot.get(nm, 0) + gr.weight
        return max(tot, key=tot.get)
    seat_bone = main_group(by["saddle"], lambda n: "Stirrup" not in n)
    # each stirrup's tread: the lowest of the saddle's vertices that ride its bone
    tread = {}
    so = by["saddle"]
    for s_, b in stir.items():
        gi = so.vertex_groups[b].index
        idx = [v.index for v in so.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)]
        q = sad[idx]
        q = q[q[:, 2] < q[:, 2].min() + 0.6]
        tread[s_] = mathutils.Vector(q.mean(0))
    print("MEASURE unit %.4f withers_u %.2f seat (y %.2f z %.2f) half_w %.2f stride %.2f u/s = %.3f m/s seat_bone %s tread L %s" % (
        unit, withers_u, seat_y, seat_z, half_w, stride_ups, stride_ups * unit, seat_bone, tuple(round(v, 2) for v in tread["L"])))

    # ---- decimation (a modifier ahead of the armature's, applied)
    def decimate(o, ratio):
        bpy.context.view_layer.objects.active = o
        md = o.modifiers.new("dec", "DECIMATE")
        md.ratio = ratio
        with bpy.context.temp_override(object=o):
            bpy.ops.object.modifier_move_to_index(modifier="dec", index=0)
            bpy.ops.object.modifier_apply(modifier="dec")
    for k, r in (("horse", 0.75), ("hair", 0.4), ("saddle", 0.4), ("bridle", 0.4)):
        decimate(by[k], r)
    # the body's own marks as COLOR_0 (on the walk's first frame, after the decimation): r how far down a leg (1 at
    # the hoof's sole, 0 at 0.55 m, over the knee and the hock: the points and the socks), g which leg ((k + 0.5) / 4:
    # near fore, off fore, near hind, off hind; 0 off the legs), b the face's front along its midline (a blaze)
    scene.frame_set(0)
    dg = bpy.context.evaluated_depsgraph_get()
    hb = by["horse"]
    e = hb.evaluated_get(dg)
    m = e.to_mesh()
    Pb = np.array([tuple(hb.matrix_world @ v.co) for v in m.vertices])
    Nb = np.array([tuple((hb.matrix_world.to_3x3() @ v.normal).normalized()) for v in m.vertices])
    e.to_mesh_clear()
    knee = 0.55 / unit
    down = np.clip(1.0 - Pb[:, 2] / knee, 0, 1)
    leg = np.where(Pb[:, 2] < knee * 1.25, (np.where(Pb[:, 1] < seat_y, 0, 2) + np.where(Pb[:, 0] > 0, 0, 1) + 0.5) / 4, 0)
    head_y = (arm.matrix_world @ arm.pose.bones[next(n for n in names if n.startswith("BN_Head_00"))].head).y
    face = np.clip((0.75 - np.abs(Pb[:, 0]) / (0.06 / unit)), 0, 1) * np.clip((-Nb[:, 1] - 0.2) / 0.4, 0, 1) * (Pb[:, 1] < head_y + 1.5 / 10 / unit)
    col = hb.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for k, c in enumerate(col.data):
        c.color = (float(down[k]), float(leg[k]), float(face[k]), 1.0)
    hb.data.color_attributes.active_color = col
    for o in by.values():
        while len(o.data.uv_layers) > 1:
            o.data.uv_layers.remove(o.data.uv_layers[-1])

    # ---- the rider, in model units, seated at the seat
    U = 1.0 / unit / 10.0  # a decimetre in model units
    seat = mathutils.Vector((0.0, seat_y, seat_z))
    bm = bmesh.new()
    kind_layer = bm.verts.layers.float.new("kind")
    groups: list[tuple[str, list]] = []

    def solid(kind, co, radius, rot=None, seg=10, rings=6, bone=None):
        m = mathutils.Matrix.Translation(co)
        if rot is not None:
            m = m @ rot.to_4x4()
        m = m @ mathutils.Matrix.Diagonal((radius[0], radius[1], radius[2], 1.0))
        res = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=m)
        for v in res["verts"]:
            v[kind_layer] = kind
        groups.append((bone or seat_bone, res["verts"]))

    def limb(kind, a, b, ra, rb, bone=None, seg=8):
        a, b = mathutils.Vector(a), mathutils.Vector(b)
        d = b - a
        rot = d.to_track_quat("Z", "Y").to_matrix()
        m = mathutils.Matrix.Translation((a + b) / 2) @ rot.to_4x4()
        res = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=ra, radius2=rb, depth=d.length, matrix=m)
        for v in res["verts"]:
            v[kind_layer] = kind
        groups.append((bone or seat_bone, res["verts"]))
        solid(kind, b, (rb, rb, rb), seg=6, rings=4, bone=bone)

    F = mathutils.Vector((0, -1, 0))  # forward
    Z = mathutils.Vector((0, 0, 1))
    X = mathutils.Vector((1, 0, 0))   # the horse's (and rider's) left
    lean = mathutils.Matrix.Rotation(-0.08, 3, "X")  # a little forward
    up = lean @ Z
    hip = seat + Z * 0.9 * U
    solid(2, hip, (1.75 * U, 1.3 * U, 1.0 * U))                                   # seat and hips (jeans)
    sh = hip + up * 4.9 * U
    limb(1, hip + up * 0.3 * U, sh, 1.45 * U, 1.7 * U, seg=10)                     # torso (shirt)
    solid(1, sh - up * 0.2 * U, (1.95 * U, 1.05 * U, 0.75 * U))                     # shoulders
    head = sh + up * 1.9 * U + F * 0.15 * U
    limb(0, sh, sh + up * 1.0 * U, 0.55 * U, 0.5 * U)                                # neck
    solid(0, head, (0.95 * U, 1.1 * U, 1.2 * U))                                    # head
    solid(5, head + up * 0.25 * U - F * 0.15 * U, (1.0 * U, 1.12 * U, 1.05 * U))     # hair over the crown and back
    hands = []
    for sgn in (1, -1):
        s0 = sh + X * sgn * 1.75 * U
        el = s0 - up * 2.7 * U + F * 0.9 * U + X * sgn * 0.2 * U
        hd = seat + Z * 2.2 * U + F * 3.3 * U + X * sgn * 0.55 * U
        limb(1, s0, el, 0.55 * U, 0.45 * U)                                        # upper arm
        limb(1, el, hd, 0.42 * U, 0.33 * U)                                        # forearm
        solid(0, hd, (0.42 * U, 0.5 * U, 0.42 * U))                                # hand
        hands.append(hd)
        # the legs: thigh forward and down round the barrel, the lower leg to the stirrup
        s = "L" if sgn > 0 else "R"
        st = tread[s]
        hp = hip + X * sgn * 1.1 * U
        kn = mathutils.Vector((sgn * (half_w + 0.75 * U), seat_y - 2.6 * U, seat_z - 2.6 * U))
        ank = st + Z * 0.9 * U + X * sgn * 0.2 * U
        limb(2, hp, kn, 0.85 * U, 0.62 * U)                                        # thigh
        limb(2, kn, ank, 0.6 * U, 0.42 * U, bone=stir[s])                          # lower leg
        solid(3, st + Z * 0.45 * U + F * 0.6 * U, (0.5 * U, 1.35 * U, 0.55 * U), bone=stir[s])  # boot
    rider = bpy.data.meshes.new("rider")
    bm.verts.index_update()
    vgroups = {}
    for bone, vs_ in groups:
        for v in vs_:
            if v.is_valid:
                vgroups[v.index] = bone
    bm.to_mesh(rider)
    bm.free()
    ro = bpy.data.objects.new("rider", rider)
    bpy.context.collection.objects.link(ro)

    # the hat: a western brim, curled a little at the sides, and its pinched crown
    hb = bmesh.new()
    hk = hb.verts.layers.float.new("kind")
    brim_z = head.z + 0.75 * U
    n_seg = 24
    ring_in, ring_out = [], []
    for k in range(n_seg):
        a = 2 * np.pi * k / n_seg
        cx, cy = np.cos(a), np.sin(a)
        curl = 0.55 * U * abs(cx) ** 2  # the sides turned up
        ring_in.append(hb.verts.new((head.x + cx * 1.05 * U, head.y + cy * 1.2 * U, brim_z)))
        ring_out.append(hb.verts.new((head.x + cx * 2.0 * U, head.y + cy * 2.3 * U, brim_z + curl - 0.1 * U)))
    top = []
    for k in range(n_seg):
        a = 2 * np.pi * k / n_seg
        cx, cy = np.cos(a), np.sin(a)
        pinch = 1.0 - 0.18 * max(0.0, -cy)  # the front pinched
        top.append(hb.verts.new((head.x + cx * 0.95 * U * pinch, head.y + cy * 1.1 * U, brim_z + 1.25 * U)))
    cap = hb.verts.new((head.x, head.y, brim_z + 1.05 * U))  # the crease
    for k in range(n_seg):
        k2 = (k + 1) % n_seg
        hb.faces.new((ring_in[k], ring_out[k], ring_out[k2], ring_in[k2]))
        hb.faces.new((ring_in[k2], top[k2], top[k], ring_in[k]))
        hb.faces.new((top[k], top[k2], cap))
    for v in hb.verts:
        v[hk] = 4
    bmesh.ops.recalc_face_normals(hb, faces=hb.faces)
    hat = bpy.data.meshes.new("hat")
    hb.to_mesh(hat)
    hb.free()
    ho = bpy.data.objects.new("hat", hat)
    bpy.context.collection.objects.link(ho)

    # the ponytail (for the riders whose hair is long and tied)
    pb = bmesh.new()
    pk = pb.verts.layers.float.new("kind")
    a0 = head + up * 0.4 * U - F * 1.0 * U
    res = bmesh.ops.create_cone(pb, cap_ends=True, segments=6, radius1=0.38 * U, radius2=0.12 * U, depth=2.4 * U,
                                matrix=mathutils.Matrix.Translation(a0 - Z * 1.2 * U - F * 0.35 * U) @ mathutils.Matrix.Rotation(0.3, 4, "X"))
    for v in pb.verts:
        v[pk] = 5
    tail = bpy.data.meshes.new("ponytail")
    pb.to_mesh(tail)
    pb.free()
    to = bpy.data.objects.new("ponytail", tail)
    bpy.context.collection.objects.link(to)

    # each vertex from the posed frame back to the bind pose by its bone's deformation on frame 0 (the armature
    # modifier's: world <- arm @ pose @ rest^-1 @ arm^-1 for a mesh at the world's origin)
    scene.frame_set(0)
    Ma = arm.matrix_world.copy()
    def undo(bone):
        return Ma @ arm.data.bones[bone].matrix_local @ arm.pose.bones[bone].matrix.inverted() @ Ma.inverted()
    for o, gmap in ((ro, vgroups), (ho, None), (to, None)):
        cache = {}
        for v in o.data.vertices:
            b = gmap.get(v.index, seat_bone) if gmap else seat_bone
            if b not in cache:
                cache[b] = undo(b)
            v.co = cache[b] @ v.co
    for o, gmap in ((ro, vgroups), (ho, None), (to, None)):
        # world placement: the rider was built in the armature's world space; bring it under the armature
        o.matrix_world = mathutils.Matrix.Identity(4)
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()
        bones = set(gmap.values()) if gmap else {seat_bone}
        vg = {b: o.vertex_groups.new(name=b) for b in bones}
        for v in o.data.vertices:
            b = gmap.get(v.index, seat_bone) if gmap else seat_bone
            vg[b].add([v.index], 1.0, "REPLACE")
        md = o.modifiers.new("arm", "ARMATURE")
        md.object = arm
        # the part as COLOR_0
        col = o.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        kinds = o.data.attributes["kind"].data
        for k, c in enumerate(col.data):
            c.color = (kinds[k].value / 8.0, 0.0, 0.0, 1.0)
        o.data.attributes.remove(o.data.attributes["kind"])
        o.data.color_attributes.active_color = col
        mat = bpy.data.materials.new(o.name)
        o.data.materials.append(mat)
        for p in o.data.polygons:
            p.use_smooth = True

    # ---- textures: the coat's maps (R detail, G the paint's white, B the bare pink skin), the mane's alpha
    horse_mat = by["horse"].data.materials[0]
    nt = horse_mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    base_img = next(l.from_node.image for l in nt.links if l.to_socket == bsdf.inputs["Base Color"] and l.from_node.type == "TEX_IMAGE")
    w, h_ = base_img.size
    px = np.array(base_img.pixels[:], dtype=np.float32).reshape(h_, w, 4)[..., :3]
    lin = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)  # an 8-bit image's pixels are its sRGB values
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    mx, mn = lin.max(-1), lin.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1e-4)
    white = np.clip((0.33 - sat) / 0.15, 0, 1) * np.clip((lum - 0.18) / 0.15, 0, 1)
    pink = np.clip((lin[..., 0] - lin[..., 1] * 1.6) / 0.15, 0, 1) * np.clip((lum - 0.12) / 0.1, 0, 1)

    def blur(a, r):
        for _ in range(3):
            c = np.cumsum(np.pad(a, ((r + 1, r), (0, 0)), mode="edge"), 0)
            a = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
            c = np.cumsum(np.pad(a, ((0, 0), (r + 1, r)), mode="edge"), 1)
            a = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
        return a
    r = max(4, w // 96)
    wm = np.clip(white, 0.02, 0.98)
    bw = blur(lum * wm, r) / np.maximum(blur(wm, r), 1e-3)
    bb = blur(lum * (1 - wm), r) / np.maximum(blur(1 - wm, r), 1e-3)
    detail = lum / np.maximum(white * bw + (1 - white) * bb, 1e-3)
    detail = np.clip(detail * 0.5, 0, 1)  # 0.5 is the coat's own colour
    out = np.dstack([detail, blur(white, 1), pink, np.ones_like(detail)]).astype(np.float32)
    tex = bpy.data.images.new("coat", w // 2, h_ // 2, alpha=True, float_buffer=False)
    tex.colorspace_settings.name = "Non-Color"
    small = out.reshape(h_ // 2, 2, w // 2, 2, 4).mean((1, 3))
    tex.pixels.foreach_set(small.ravel())
    tex.file_format = "WEBP"
    for n in list(nt.nodes):
        if n.type == "NORMAL_MAP" or (n.type == "TEX_IMAGE" and n.image.name != base_img.name):
            nt.nodes.remove(n)
    tn = next(n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image.name == base_img.name)
    tn.image = tex
    # the mane and tail: their strands as base colour and alpha
    hm = by["hair"].data.materials[0]
    hnt = hm.node_tree
    hb_ = next(n for n in hnt.nodes if n.type == "BSDF_PRINCIPLED")
    himg = next(l.from_node for l in hnt.links if l.to_socket == hb_.inputs["Base Color"] and l.from_node.type == "TEX_IMAGE")
    for n in list(hnt.nodes):
        if n.type == "NORMAL_MAP" or (n.type == "TEX_IMAGE" and n.name != himg.name):
            hnt.nodes.remove(n)
    # (the strands are a one-channel picture, which the WebP writer refuses: copied into an RGBA one)
    src_img = himg.image
    src_img.scale(512, 512)
    mane = bpy.data.images.new("mane", 512, 512, alpha=False)
    mane.pixels.foreach_set(np.array(src_img.pixels[:], dtype=np.float32))
    mane.file_format = "WEBP"
    himg.image = mane
    # the tack: its base colour only, at half size
    for key in ("saddle",):
        sm = by[key].data.materials[0]
        snt = sm.node_tree
        sb = next(n for n in snt.nodes if n.type == "BSDF_PRINCIPLED")
        simg = next(l.from_node for l in snt.links if l.to_socket == sb.inputs["Base Color"] and l.from_node.type == "TEX_IMAGE")
        for n in list(snt.nodes):
            if n.type == "NORMAL_MAP" or (n.type == "TEX_IMAGE" and n.name != simg.name):
                snt.nodes.remove(n)
        simg.image.scale(512, 512)

    scene["riders"] = 1
    bpy.context.scene.world = None
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    extras = {
        "unit_m": unit, "withers_m": WITHERS_M, "stride_m_per_clip_s": stride_ups * unit, "clip_s": 1.0,
        "seat_m": float(seat_z * unit), "half_width_m": half_w * unit, "triangles": tris,
        "source": "Horse by Henry S (henry_7), CC BY 4.0, sketchfab a6f860e43e364619bccb174a1ac7d0c9",
    }
    scene["riders_extras"] = json.dumps(extras)
    print("EXTRAS", json.dumps(extras))
    OUT_BIN.parent.mkdir(parents=True, exist_ok=True)
    glb = OUT_BIN.with_suffix(".glb")
    bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format="GLB", export_image_format="WEBP", export_animations=True,
        export_animation_mode="ACTIONS", export_tangents=False, export_texcoords=True, export_normals=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_skins=True, export_morph=False,
        export_extras=True, export_yup=True, export_apply=False, export_optimize_animation_size=True,
    )
    # asset.extras carry the measures (the exporter writes scene extras; move them to the asset)
    import struct
    b = glb.read_bytes()
    n = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + n])
    j.setdefault("asset", {})["extras"] = extras
    for sc in j.get("scenes", []):
        sc.pop("extras", None)
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    rest = b[20 + n:]
    out_b = b"glTF" + struct.pack("<II", 2, 12 + 8 + len(js) + len(rest)) + struct.pack("<I", len(js)) + b"JSON" + js + rest
    OUT_BIN.write_bytes(out_b)
    glb.unlink()
    print("WROTE", OUT_BIN, len(out_b), "bytes", tris, "triangles")


def main() -> None:
    args = sys.argv[1:]
    if "--" in args:  # inside Blender
        rest = args[args.index("--") + 1:]
        if rest and rest[0] == "model":
            model()
        return
    debug = Path(args[args.index("--debug") + 1]) if "--debug" in args else None
    if "--model-only" not in args:
        tr = trail(debug)
        OUT_JSON.write_text(json.dumps({
            "$comment": "Written by pipeline/wyoming_riders.py (its docstring is the manual); do not edit by hand.",
            "what": "the riders' trail along the crest of the bend's outer bank: points (east, north) in the gate's frame every 2 m, in through the north edge and out through the south",
            "checks": tr["checks"], "points": tr["points"],
        }, separators=(",", ":")) + "\n")
        print("wrote", OUT_JSON)
    if "--path-only" not in args:
        subprocess.run([BLENDER, "-b", "--python", str(Path(__file__).resolve()), "--", "model"], check=True)


if __name__ == "__main__":
    main()
