"""The Wyoming island's riders: his family's trail ride along the river bend, as a skinned horse and its riders and
the trail they walk.

    pipeline/.venv/bin/python -m pipeline.wyoming_riders [--path-only | --model-only] [--debug <folder>]

Reads   pipeline/terrain_cache/source/sketchfab/horse-henry7/model.glb   ("Horse" by Henry S (henry_7 on Sketchfab),
        CC BY 4.0, https://sketchfab.com/3d-models/a6f860e43e364619bccb174a1ac7d0c9: a rigged horse with a western
        saddle, a bridle and 28 clips; a downloaded file, read here as data only)
        site/public/_islands/wyoming/bend/ (bed.bin, wet.png, gravel.png, bank.png, trees.bin: the bend's sheets)
Writes  site/public/_islands/wyoming/riders.bin   a binary glTF (named .bin so the folder's ignore rule keeps it out of
                                                  git; about 1.2 MB): the horse, its tack and a rider, one skeleton,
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
4. The riders (round eight, Jack, October 13: the riders, his family, to be improved too): two
   MakeHuman figures, a man's and a woman's, made, dressed and seated by pipeline/wyoming_rider_figure.py (the hm08
   base mesh and its macros through MPFB in background Blender, CC0; MakeHuman's CC0 system assets: a collared
   long-sleeved shirt and jeans, boots, eyebrows, eyes, and the woman's long hair and ponytail; all credited in
   site/src/islands/SOURCES.md): the hips over the seat, the legs by IK to the stirrups' treads round the barrel, the
   arms by IK to the hands over the horn, thumbs up round the reins; decimated (the head to 9%, the hands to 3.5%,
   the clothes to 13.5%) and classed face by face into the kinds below (a vertex for each of its kinds, so no triangle
   spans two). Skinned the bake's way: the lower leg's share (MakeHuman's own weights on the calf, foot and ball) on
   its stirrup's bone, the rest on the saddle's. Each body has its own hat (the western brim fitted to the head's
   measures), over-layer (the shirt's body off the arms and above the belt, lifted 8 mm, open down the front: a vest
   or a shirt worn open) and sunglasses; the hair is the scalp painted and lifted 9 mm, the woman's long hair and
   ponytail MakeHuman's; the reins as before, from the man's fists (the woman's are at the same IK targets). The parts
   (riders.ts DRAWS): rider, hat, ponytail, over, long, glasses, reins, then rider_f, hat_f, over_f, glasses_f; riders.ts
   folds the body a rider does not have. COLOR_0: r the kind / 16 (KIND: 0 skin, 1 shirt, 2 jeans, 3 boots, 4 hat, 5 hair,
   6 over, 7 sleeve, 8 forearm, 9 eye (the iris), 10 brow, 11 lip, 12 glass, 13 rein, 14 band, 15 white (the eye's)),
   g the walk's sway (0 at the seat, 1 at the crown), b the sun's share under a hat's brim; TEXCOORD_0 metres (the
   shirt's own pattern pieces scaled to the body, so a plaid follows its seams). 6,263 triangles a rider with both
   bodies (3,796 in round seven's lofted figure, kept as riders-r7.bin for ?figure=old). The figure is seated from
   the seat's bone, the stirrups' treads and the bit's rings as measured here, so it can be seated again on another
   horse.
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
# the horse (round eight): "c676", Horse_walking with Henry's tack, mane and tail fitted (pipeline/wyoming_riders_horse.py), or
# "henry", Henry S's horse as until round eight (RIDERS_HORSE=henry)
HORSE = __import__("os").environ.get("RIDERS_HORSE", "c676")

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
    if HORSE == "c676":
        sys.path.insert(0, str(ROOT))
        from pipeline import wyoming_riders_horse
        arm, by, _swapped = wyoming_riders_horse.swap(ROOT, arm, by)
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
    brid = posed(by["bridle"])
    # the bit's rings: the bridle's lowest points at the front of the head, one each side of the mouth
    lowf = brid[(brid[:, 2] < brid[:, 2].min() + 0.8) & (brid[:, 1] < brid[:, 1].min() + 2.5)]
    xm = float(np.median(lowf[:, 0]))  # (the head's midline: round eight's horse carries its head a little off the body's)
    bit = {s_: mathutils.Vector(lowf[(lowf[:, 0] > xm) if s_ == "L" else (lowf[:, 0] < xm)].mean(0)) for s_ in ("L", "R")}
    print("BIT", {k: tuple(round(x, 2) for x in v) for k, v in bit.items()}, "bridle low-front", len(lowf), lowf.min(0).round(2), lowf.max(0).round(2))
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
    for k, r in (("horse", wyoming_riders_horse.BODY_KEEP if HORSE == "c676" else 0.75), ("hair", 0.4), ("saddle", 0.4), ("bridle", 0.4)):
        if k == "horse" and HORSE == "c676":
            wyoming_riders_horse.decimate_soft(by[k], r, decimate, bpy)
        else:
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
    P_horse = Pb  # (kept for the coat's paint, pipeline/wyoming_riders_horse.py coat: the figure's step below reuses the name)
    Nb = np.array([tuple((hb.matrix_world.to_3x3() @ v.normal).normalized()) for v in m.vertices])
    e.to_mesh_clear()
    knee = 0.55 / unit
    down = np.clip(1.0 - Pb[:, 2] / knee, 0, 1)
    leg = np.where(Pb[:, 2] < knee * 1.25, (np.where(Pb[:, 1] < seat_y, 0, 2) + np.where(Pb[:, 0] > 0, 0, 1) + 0.5) / 4, 0)
    if HORSE == "c676":
        leg = wyoming_riders_horse.legs(hb, arm, seat_y, knee, Pb, np)
    head_y = (arm.matrix_world @ arm.pose.bones[next(n for n in names if n.startswith("BN_Head_00"))].head).y
    face = np.clip((0.75 - np.abs(Pb[:, 0]) / (0.06 / unit)), 0, 1) * np.clip((-Nb[:, 1] - 0.2) / 0.4, 0, 1) * (Pb[:, 1] < head_y + 1.5 / 10 / unit)
    col = hb.data.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    for k, c in enumerate(col.data):
        c.color = (float(down[k]), float(leg[k]), float(face[k]), 1.0)
    hb.data.color_attributes.active_color = col
    for o in by.values():
        while len(o.data.uv_layers) > 1:
            o.data.uv_layers.remove(o.data.uv_layers[-1])

    # ---- the rider, in model units, seated at the seat (round seven, the finish: a rounded figure with a face, reins
    # and an over-layer). Every part is lofted from rings (superellipses round an axis), so the torso, the limbs and the
    # head are smooth solids rather than boxes; where the dress changes along a part (the belt, a sleeve's hem, the
    # collar) the ring is doubled, so no triangle spans two kinds. Per vertex: COLOR_0 r the kind / 16 (KIND below), g the
    # sway (0 at the seat to 1 at the crown: how far the walk's sway moves it, riders.ts), b the sun's share (under a hat's
    # brim the face, the neck and the hair are shaded); TEXCOORD_0 metres round and along the part (the shirts' plaid).
    KIND = {"skin": 0, "shirt": 1, "jeans": 2, "boots": 3, "hat": 4, "hair": 5, "over": 6, "sleeve": 7, "forearm": 8,
            "eye": 9, "brow": 10, "lip": 11, "glass": 12, "rein": 13, "band": 14, "white": 15}
    U = 1.0 / unit / 10.0  # a decimetre in model units
    seat = mathutils.Vector((0.0, seat_y, seat_z))
    F = mathutils.Vector((0, -1, 0))  # forward
    Z = mathutils.Vector((0, 0, 1))
    X = mathutils.Vector((1, 0, 0))   # the horse's (and rider's) left
    lean = mathutils.Matrix.Rotation(0.04, 3, "X")  # a touch forward of upright (a western seat)
    up = (lean @ Z).normalized()
    fw = (lean @ F).normalized()
    hip = seat + Z * 0.9 * U
    SB = [(seat_bone, 1.0)]
    sway_lo, sway_span = seat_z + 0.4 * U, 7.6 * U

    # ---- the riders' bodies (round eight): MakeHuman figures seated by pipeline/wyoming_rider_figure.py
    import os
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import wyoming_rider_figure as fig
    def targets():
        T = {"hip": seat + Z * 0.95 * U + F * 0.1 * U, "lean": 0.05, "ankle": {}, "knee": {}, "wrist": {}, "elbow": {}}
        for sgn, s_ in ((1, "L"), (-1, "R")):
            st_ = tread[s_]
            T["ankle"][s_] = st_ + Z * 0.85 * U - F * 0.35 * U + X * sgn * 0.25 * U
            T["knee"][s_] = mathutils.Vector((sgn * (half_w + 0.8 * U), seat_y - 2.6 * U, seat_z - 2.4 * U))
            Hd = seat + Z * 2.5 * U + F * 3.0 * U + X * sgn * 0.6 * U
            T["wrist"][s_] = Hd - F * 0.55 * U + Z * 0.25 * U + X * sgn * 0.1 * U
            T["elbow"][s_] = hip + up * 2.0 * U - F * 1.5 * U + X * sgn * 3.0 * U
        m = lambda v: tuple(np.array(v) * unit)
        return {k: (m(v) if not isinstance(v, (dict, float)) else ({a: m(b) for a, b in v.items()} if isinstance(v, dict) else v)) for k, v in T.items()}
    figures = {sx: fig.build(sx, targets()) for sx in ("m", "f")}

    class Part:
        def __init__(self, name):
            self.name = name
            self.bm = bmesh.new()
            self.kind = self.bm.verts.layers.float.new("kind")
            self.sway = self.bm.verts.layers.float.new("sway")
            self.vis = self.bm.verts.layers.float.new("vis")
            self.uvl = self.bm.loops.layers.uv.new("UVMap")
            self.w = {}

        def vert(self, co, kind, w, sway=None):
            v = self.bm.verts.new(co)
            v[self.kind] = KIND[kind]
            v[self.vis] = 1.0
            v[self.sway] = sway if sway is not None else float(np.clip((co.z - sway_lo) / sway_span, 0, 1))
            self.w[v] = w
            return v

        def face(self, vs, uvs, want):
            f = self.bm.faces.new(vs)
            for l, uv in zip(f.loops, uvs):
                l[self.uvl].uv = uv
            f.normal_update()
            if want is not None and f.normal.dot(want) < 0:
                f.normal_flip()
            return f

    def sup(t, n):
        c, s = np.cos(t), np.sin(t)
        e = 2.0 / n
        return float(np.sign(c) * abs(c) ** e), float(np.sign(s) * abs(s) ** e)

    def loft(part, rings, seg, n=2.0, ang=None, cap0=True, cap1=True):
        """rings: dicts c (centre), a, b (half-axes at angle 0 and 90 degrees), kind, w (bones), split (a doubled ring:
        no band to the ring before), sway (optional). ang: an open range of angles (no caps), else a closed ring."""
        closed = ang is None
        a0, a1 = (0.0, 2 * np.pi) if closed else ang
        ncol = seg if closed else seg + 1
        rows, us, vs_ = [], [], []
        v = 0.0
        for i, r in enumerate(rings):
            if i and not r.get("split"):
                v += (r["c"] - rings[i - 1]["c"]).length * unit
            pts = []
            for k in range(seg + 1):
                cx, cy = sup(a0 + (a1 - a0) * k / seg, n)
                pts.append(r["c"] + r["a"] * cx + r["b"] * cy)
            u = [0.0]
            for k in range(1, seg + 1):
                u.append(u[-1] + (pts[k] - pts[k - 1]).length * unit)
            rows.append([part.vert(pts[k], r["kind"], r["w"], r.get("sway")) for k in range(ncol)])
            us.append(u)
            vs_.append(v)
        for i in range(len(rings) - 1):
            if rings[i + 1].get("split"):
                continue
            axis = (rings[i]["c"] + rings[i + 1]["c"]) / 2
            for k in range(seg):
                k1 = (k + 1) % ncol
                q = (rows[i][k], rows[i][k1], rows[i + 1][k1], rows[i + 1][k])
                uv = ((us[i][k], vs_[i]), (us[i][k + 1], vs_[i]), (us[i + 1][k + 1], vs_[i + 1]), (us[i + 1][k], vs_[i + 1]))
                mid = sum((x.co for x in q), mathutils.Vector()) / 4
                part.face(q, uv, mid - axis)
        if closed:
            for end, ok in ((0, cap0), (-1, cap1)):
                if not ok:
                    continue
                r = rings[end]
                nb = rings[1]["c"] if end == 0 else rings[-2]["c"]
                d = r["c"] - nb
                if d.length < 1e-9:
                    d = r["a"].cross(r["b"]) * (1 if end else -1)
                cv = part.vert(r["c"] + d.normalized() * r.get("dome", 0.0), r["kind"], r["w"], r.get("sway"))
                row = rows[end]
                for k in range(seg):
                    part.face((cv, row[k], row[(k + 1) % ncol]), ((0, vs_[end]), (us[end][k], vs_[end]), (us[end][k + 1], vs_[end])), d)
        return rows

    def blob(part, c, ax, ay, az, kind, w, seg=10, rings=6, sway=None):
        """an ellipsoid: half-axes ax, ay, az (vectors)"""
        rr = []
        for i in range(1, rings):
            ph = np.pi * i / rings
            rr.append({"c": c - az * np.cos(ph), "a": ax * np.sin(ph), "b": ay * np.sin(ph), "kind": kind, "w": w, "sway": sway})
        rr[0]["dome"] = az.length * (1 - np.cos(np.pi / rings))
        rr[-1]["dome"] = az.length * (1 - np.cos(np.pi / rings))
        loft(part, rr, seg)

    def frame_of(t, ref):
        a = (ref - t * ref.dot(t))
        if a.length < 1e-6:
            a = t.orthogonal()
        a.normalize()
        return a, t.cross(a).normalized()

    def tube(part, pts, radii, kinds, ws, seg=10, ref=None, cap0=True, cap1=True, sways=None):
        """a tube along a polyline; where kinds change at a point the ring is doubled"""
        ref = ref or Z
        rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            a, b = frame_of(t, ref)
            sw = sways[i] if sways else None
            if i and kinds[i] != kinds[i - 1]:
                rings.append({"c": p, "a": a * radii[i], "b": b * radii[i], "kind": kinds[i - 1], "w": ws[i], "sway": sw})
                rings.append({"c": p, "a": a * radii[i], "b": b * radii[i], "kind": kinds[i], "w": ws[i], "sway": sw, "split": True})
            else:
                rings.append({"c": p, "a": a * radii[i], "b": b * radii[i], "kind": kinds[i], "w": ws[i], "sway": sw})
        loft(part, rings, seg, cap0=cap0, cap1=cap1)

    def at(h, fwd=0.0, side=0.0):
        return hip + up * h * U + fw * fwd * U + X * side * U

    def mixw(wa, wb, f):
        d = {}
        for b_, x in wa:
            d[b_] = d.get(b_, 0) + x * (1 - f)
        for b_, x in wb:
            d[b_] = d.get(b_, 0) + x * f
        return [(b_, x) for b_, x in d.items() if x > 1e-4]

    # the parts (riders.ts DRAWS' rider): the man's body and what fits his head, the parts every rider may wear, then
    # the woman's body and what fits hers (riders.ts folds the body a rider does not have)
    parts = {k: Part(k) for k in ("rider", "hat", "ponytail", "over", "long", "glasses", "reins", "rider_f", "hat_f", "over_f", "glasses_f")}
    stir_w = {s_: [(stir[s_], 1.0)] for s_ in ("L", "R")}

    def vnormals(P, faces):
        N = np.zeros_like(P)
        for f in faces:
            for j in range(1, len(f) - 1):
                n = np.cross(P[f[j]] - P[f[0]], P[f[j + 1]] - P[f[0]])
                for i in (f[0], f[j], f[j + 1]):
                    N[i] += n
        return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)

    def put(part, pc, rename=None, only=None, lift=0.0, normals=None):
        """a figure's piece (metres) into a part (model units): a vertex for each of a vertex's kinds, so no triangle
        spans two; the lower leg's share on its stirrup's bone, the rest on the seat's"""
        P = pc["P"] / unit
        made = {}
        n = 0
        for f, k, uv in zip(pc["faces"], pc["kinds"], pc["uv"]):
            if only and k not in only:
                continue
            kk = rename.get(k, k) if rename else k
            vs = []
            for i in f:
                if (i, kk) not in made:
                    co = mathutils.Vector(P[i])
                    if lift:
                        co = co + mathutils.Vector(normals[i]) * lift
                    made[(i, kk)] = part.vert(co, kk, mixw(SB, stir_w["L" if P[i][0] > 0 else "R"], float(pc["ss"][i])))
                vs.append(made[(i, kk)])
            if len(set(vs)) < 3:
                continue
            try:
                part.face(vs, uv, None)
                n += 1
            except ValueError:  # (a face the decimation left twice)
                pass
        return n

    heads = {}
    for sx, sfx in (("m", ""), ("f", "_f")):
        pcs = figures[sx]["pieces"]
        bones_ = figures[sx]["bones"]
        body_p = parts["rider" + sfx]
        for key in ("body", "suit", "boots", "brows", "eyes"):
            put(body_p, pcs[key], {"scalp": "hair"})
        # the hair's volume: the scalp again, lifted off the painted one
        b_ = pcs["body"]
        put(body_p, b_, {"scalp": "hair"}, only={"scalp"}, lift=0.009 / unit, normals=vnormals(b_["P"], b_["faces"]))
        # the over-layer (a vest, or a shirt worn open over a top): the shirt's body (not its sleeves) a little out,
        # open down the front
        s_ = pcs["suit"]
        Ps = s_["P"]
        cy = Ps[[i for f, k in zip(s_["faces"], s_["kinds"]) if k == "shirt" for i in f]][:, 1].mean()
        keep_ = [j for j in s_["torso"] if not (abs(Ps[list(s_["faces"][j])][:, 0].mean()) < 0.024 and Ps[list(s_["faces"][j])][:, 1].mean() < cy)]
        ov = {"P": Ps, "ss": s_["ss"], "faces": [s_["faces"][j] for j in keep_], "uv": [s_["uv"][j] for j in keep_], "kinds": ["over"] * len(keep_)}
        put(parts["over" + sfx], ov, lift=0.008 / unit, normals=vnormals(Ps, s_["faces"]))
        # the head's measures (metres): the eyes' level, the crown, the head's half-width and half-depth there
        Pb = b_["P"]
        ez = float(pcs["eyes"]["P"][:, 2].mean())
        hv = Pb[Pb[:, 2] > bones_["head"][0][2]]
        crown = float(hv[:, 2].max())
        bandv = hv[np.abs(hv[:, 2] - ez) < 0.02]
        yf, yb = float(bandv[:, 1].min()), float(bandv[:, 1].max())
        hw = float(np.percentile(np.abs(bandv[:, 0]), 85))
        Hc_ = mathutils.Vector((0.0, (yf + yb) / 2, ez - 0.01)) / unit
        eyes_c = {s: mathutils.Vector(pcs["eyes"]["P"][(pcs["eyes"]["P"][:, 0] > 0) == (s == "L")].mean(0)) / unit for s in ("L", "R")}
        # head units: the old lofted head's half-width 0.78 dm, half-depth 0.98, crown 1.22 over its centre
        sxf, syf, szf = hw / 0.078, ((yb - yf) / 2) / 0.098, (crown + 0.009 - (ez - 0.01)) / 0.122
        heads[sx] = {"Hc": Hc_, "X": X * sxf, "fw": fw * syf, "up": up * szf, "eyes": eyes_c, "front": yf / unit, "hw": hw / unit}
        print("FIG", sx, "head: half-width %.3f half-depth %.3f crown over the eyes %.3f m; scale %.2f %.2f %.2f" % (hw, (yb - yf) / 2, crown - ez, sxf, syf, szf))

    def dress_head(sx, sfx):
        h_ = heads[sx]
        Hc, Xh, fh, uh = h_["Hc"], h_["X"], h_["fw"], h_["up"]
        # sunglasses: a lens before each eye, the temples back to the ears, the bridge
        g = parts["glasses" + sfx]
        for sgn, s in ((1, "L"), (-1, "R")):
            e = h_["eyes"][s]
            lens = mathutils.Vector((e.x + sgn * 0.002 / unit, h_["front"] - 0.004 / unit, e.z))
            blob(g, lens, X * 0.026 / unit, fw * 0.004 / unit, up * 0.018 / unit, "glass", SB, seg=12, rings=4)
            blob(g, mathutils.Vector((sgn * (h_["hw"] + 0.002 / unit), lens.y + 0.045 / unit, e.z + 0.006 / unit)),
                 X * 0.002 / unit, fw * 0.045 / unit, up * 0.0025 / unit, "glass", SB, seg=4, rings=3)
        bc = (h_["eyes"]["L"] + h_["eyes"]["R"]) / 2
        blob(g, mathutils.Vector((0.0, h_["front"] - 0.006 / unit, bc.z + 0.006 / unit)), X * 0.011 / unit, fw * 0.002 / unit, up * 0.0025 / unit, "glass", SB, seg=4, rings=3)
        if sx == "f":
            # long hair (his mother's, to the shoulders) and the ponytail (his sister's): MakeHuman's, fitted to her head
            put(parts["long"], figures["f"]["pieces"]["long"])
            put(parts["ponytail"], figures["f"]["pieces"]["tail"])
        # the hat: a western brim curled up at the sides and dipped front and back, with a top and an underside
        # (shaded), the crown with its crease, and a band
        hat = parts["hat" + sfx]
        hz0 = 0.58
        NS = 28
        brim = {"top": [], "bot": []}
        for k in range(NS + 1):
            t = 2 * np.pi * k / NS
            cx, cy_ = np.cos(t), np.sin(t)  # cx lateral, cy forward
            curl = 0.6 * abs(cx) ** 2.2 - 0.12 * abs(cy_) ** 2
            inner = Hc + uh * hz0 * U + Xh * cx * 0.86 * U + fh * cy_ * 1.06 * U
            outer = Hc + uh * hz0 * U + up * (curl - 0.05) * U + X * cx * 2.05 * U + fw * (cy_ * 2.3 + 0.1) * U
            brim["top"].append((inner + up * 0.03 * U, outer + up * 0.03 * U))
            brim["bot"].append((inner - up * 0.03 * U, outer - up * 0.03 * U))
        for side, want in (("top", up), ("bot", -up)):
            vi = [hat.vert(p[0], "hat", SB) for p in brim[side][:NS]]
            vo = [hat.vert(p[1], "hat", SB) for p in brim[side][:NS]]
            if side == "bot":
                for v in vi + vo:
                    v[hat.vis] = 0.4
            for k in range(NS):
                k1 = (k + 1) % NS
                hat.face((vi[k], vo[k], vo[k1], vi[k1]), ((k / NS, 0), (k / NS, 1), ((k + 1) / NS, 1), ((k + 1) / NS, 0)), want)
        ra = [hat.vert(p[1], "hat", SB) for p in brim["top"][:NS]]
        rb = [hat.vert(p[1], "hat", SB) for p in brim["bot"][:NS]]
        for k in range(NS):
            k1 = (k + 1) % NS
            out = (ra[k].co + ra[k1].co) / 2 - Hc
            hat.face((ra[k], ra[k1], rb[k1], rb[k]), ((0, 0), (0, 0), (0, 0), (0, 0)), out - up * out.dot(up))
        crown_ = [(hz0, 0.86, 1.06, 0.0), (hz0 + 0.65, 0.9, 1.08, -0.02), (hz0 + 1.25, 0.84, 1.0, -0.05)]
        rings = [{"c": Hc + uh * z * U + fh * f * U, "a": Xh * hw_ * U, "b": fh * hd_ * U, "kind": "hat", "w": SB} for z, hw_, hd_, f in crown_]
        rings[-1]["dome"] = -0.22 * U
        loft(hat, rings, 24, cap0=False)
        rings = [{"c": Hc + uh * z * U, "a": Xh * 0.885 * U, "b": fh * 1.085 * U, "kind": "band", "w": SB} for z in (hz0 + 0.04, hz0 + 0.24)]
        loft(hat, rings, 24, cap0=False, cap1=False)
        # the brim's shade: the face, the neck and the hair under a hat get a share of the sun by how far under the
        # brim (the sun about 45 degrees up: shaded down to as far below the brim as the brim reaches out)
        shaded = {KIND[k] for k in ("skin", "eye", "white", "brow", "lip", "hair", "glass")}
        for p_ in [parts["rider" + sfx], parts["glasses" + sfx]] + ([parts["long"], parts["ponytail"]] if sx == "f" else []):
            for v in p_.bm.verts:
                if v[p_.kind] not in shaded:
                    continue
                rel = v.co - Hc
                x_, y_, z_ = rel.dot(Xh.normalized()) / (U * Xh.length), rel.dot(fh.normalized()) / (U * fh.length), rel.dot(uh.normalized()) / (U * uh.length)
                if z_ > hz0 or z_ < -3.0:
                    continue
                r = np.hypot(x_ / 2.05, (y_ - 0.1) / 2.3)
                reach = max(0.0, (1.0 - r)) * 2.1
                depth = hz0 - z_
                v[p_.vis] = float(0.32 + 0.68 * np.clip((depth - reach) / 0.6 + 0.5, 0, 1))

    dress_head("m", "")
    dress_head("f", "_f")
    # the reins start in the man's fists (the woman's are at the same IK targets)
    hands = {}
    for s_, sfx in (("L", "l"), ("R", "r")):
        bm_ = figures["m"]["bones"]
        hands[s_] = mathutils.Vector((bm_[f"hand_{sfx}"][0] * 0.4 + bm_[f"middle_01_{sfx}"][0] * 0.6) / unit)

    # the reins: from each hand forward along the neck to the bit's ring at that side of the mouth, slack in a curve
    # over the neck's side; skinned from the saddle's bone at the hand through the neck's to the head's at the bit, so
    # they move with the horse's head
    neck_bones = [n for n in names if n.startswith("BN_Neck_") and "end" not in n and n.count("_") == 4]
    head_bone = next(n for n in names if n.startswith("BN_Head_00"))
    for sgn in (1, -1):
        s_ = "L" if sgn > 0 else "R"
        P0 = hands[s_] + fw * 0.35 * U - X * sgn * 0.05 * U
        P2 = bit[s_]
        mid = P0.lerp(P2, 0.5)
        nb_ = min(neck_bones, key=lambda n: ((arm.matrix_world @ arm.pose.bones[n].head) - mid).length)
        slab = body[(np.abs(body[:, 1] - mid.y) < 0.6) & (body[:, 2] > mid.z - 2.5 * U)]
        nw = float(np.abs(slab[:, 0]).max()) if len(slab) else 1.5 * U
        P1 = mid + X * sgn * max(0.0, nw + 0.25 * U - abs(mid.x)) * 2 - Z * 1.6 * U
        pts, ws, sw = [], [], []
        hand_sway = float(np.clip((P0.z - sway_lo) / sway_span, 0, 1))
        for i in range(15):
            t = i / 14
            pts.append(P0 * (1 - t) ** 2 + P1 * 2 * t * (1 - t) + P2 * t * t)
            ws.append(mixw(SB, [(nb_, 1.0)], t * 2) if t <= 0.5 else mixw([(nb_, 1.0)], [(head_bone, 1.0)], t * 2 - 1))
            sw.append(hand_sway * (1 - t))
        tube(parts["reins"], pts, [0.075 * U] * 15, ["rein"] * 15, ws, seg=4, ref=Z, sways=sw)
        print("REIN", s_, "neck bone", nb_, "neck half-width %.2f" % nw, "bit", tuple(round(v, 2) for v in P2))

    # each part from the posed frame back to the bind pose by the inverse of its vertices' blended deformation on frame 0
    # (the armature modifier's, per bone: world <- arm @ pose @ rest^-1 @ arm^-1 for a mesh at the world's origin)
    scene.frame_set(0)
    Ma = arm.matrix_world.copy()
    deform = {}
    def D(bone):
        if bone not in deform:
            deform[bone] = Ma @ arm.pose.bones[bone].matrix @ arm.data.bones[bone].matrix_local.inverted() @ Ma.inverted()
        return deform[bone]
    rider_objs = []
    for name, p_ in parts.items():
        bm = p_.bm
        bm.verts.index_update()
        wmap = {v.index: p_.w[v] for v in bm.verts}
        sway_v = {v.index: v[p_.sway] for v in bm.verts}
        vis_v = {v.index: v[p_.vis] for v in bm.verts}
        kind_v = {v.index: v[p_.kind] for v in bm.verts}
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for a_ in ("kind", "sway", "vis"):
            if a_ in me.attributes:
                me.attributes.remove(me.attributes[a_])
        o = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(o)
        cache = {}
        for v in me.vertices:
            key = tuple(sorted(wmap[v.index]))
            if key not in cache:
                m = mathutils.Matrix(((0, 0, 0, 0),) * 4)
                for b_, x in key:
                    m = m + D(b_) * x
                cache[key] = m.inverted()
            v.co = cache[key] @ v.co
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()
        vg = {}
        for v in me.vertices:
            for b_, x in wmap[v.index]:
                if b_ not in vg:
                    vg[b_] = o.vertex_groups.new(name=b_)
                vg[b_].add([v.index], float(x), "REPLACE")
        md = o.modifiers.new("arm", "ARMATURE")
        md.object = arm
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for k, c in enumerate(col.data):
            c.color = (kind_v[k] / 16.0, sway_v[k], vis_v[k], 1.0)
        me.color_attributes.active_color = col
        mat = bpy.data.materials.new(name)
        me.materials.append(mat)
        for p in me.polygons:
            p.use_smooth = True
        rider_objs.append(o)
    print("RIDER", {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in rider_objs})
    if os.environ.get("RIDER_FIGURE_DEBUG"):
        dbg = Path(os.environ["RIDER_FIGURE_DEBUG"])
        dbg.mkdir(parents=True, exist_ok=True)
        sxd = os.environ.get("RIDER_FIGURE_SEX", "m")
        for o in rider_objs:
            o.hide_render = o.name.endswith("_f") != (sxd == "f") or o.name in os.environ.get("RIDER_FIGURE_HIDE", "ponytail,long,glasses,glasses_f,over,over_f").split(",")
        sc = bpy.context.scene
        sc.render.engine = "BLENDER_WORKBENCH"
        sc.display.shading.light = "STUDIO"
        sc.display.shading.color_type = "OBJECT"
        sc.render.resolution_x, sc.render.resolution_y = 900, 900
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        bpy.context.collection.objects.link(cam)
        sc.camera = cam
        cam.data.lens = 50
        sc.display.shading.color_type = "RANDOM"
        sx_ = os.environ.get("RIDER_FIGURE_SEX", "m")
        hd_ = mathutils.Vector(figures[sx_]["bones"]["head"][0] / unit)
        aim = seat + Z * 2.5 * U
        for name, d in (("side", X * 1.0), ("front", F * 1.0 + X * 0.6), ("back", -F * 1.0 + X * 0.2), ("face", F * 1.0 + X * 0.35)):
            dist = (6 if name == "face" else 26) * U
            tgt = hd_ + Z * 0.8 * U if name == "face" else aim
            cam.location = tgt + d.normalized() * dist + Z * (0.3 if name == "face" else 4.0) * U
            cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = str(dbg / f"{os.environ.get('RIDER_FIGURE_SEX', 'm')}-{name}.png")
            bpy.ops.render.render(write_still=True)
        print("DEBUG RENDERS", dbg)
        return

    # ---- textures: the coat's maps (R detail, G the paint's white, B the bare pink skin), the mane's alpha
    if HORSE == "c676":
        wyoming_riders_horse.coat(by["horse"], P_horse, np, bpy, unit)
    else:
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
        # (round eight) the division leaves dark rims along the paint's patches, which drew dark blotches across the
        # muscles at 5 m: in the R channel (512 px) the band between 13 and 33 px had a standard deviation of 0.068 against
        # 0.033 above it. So everything broader than about 2% of the width is divided out of the detail too, and only the
        # hair's fine light and dark is kept (the form is the shading's and the coat's sheen, riders.ts)
        detail = np.clip(detail / np.maximum(blur(detail, max(4, w // 128)), 1e-3) * 0.5, 0, 1)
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
        "source": wyoming_riders_horse.SOURCE if HORSE == "c676" else "Horse by Henry S (henry_7), CC BY 4.0, sketchfab a6f860e43e364619bccb174a1ac7d0c9",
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
