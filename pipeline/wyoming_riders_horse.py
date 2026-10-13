"""The Wyoming riders' horse from round eight: "Horse_walking" by majidakbarimoganjogi (Sketchfab c676020209c44f71bd4b1b83bba5585c,
CC BY 4.0, rigged in 3ds Max CAT, a one-second walk cycle four times over), with Henry S's tack and mane and tail fitted
to it. Runs inside Blender, called from pipeline/wyoming_riders.py model() right after Henry's horse is imported.

Jack, October 13, found the horses' motion and build stiff and in need of work, and allowed ready-made horses, recoloured. Henry's walk, measured
on its bake: the head and neck turn 0.0 to 0.2 degrees over the cycle, the poll rises and falls 2.6 cm, the croup 0.6,
the stride 0.90 m a cycle, the near fore sliding 1.5 m/s while planted at the island's pace (the off
fore 0.26). This horse's walk, measured the same way (the
skinned vertices at 48 phases, scaled to a back of 1.47 m at mid-length): a four-beat lateral walk (right hind 0.98,
right fore 0.23, left hind 0.48, left fore 0.73, each on the ground 56 to 58% of the cycle), the stride 1.50 m a
cycle, the head's travel 11.4 cm and its pitch 10.9 degrees, the neck 12 degrees, the withers 5.2 cm, the croup 6.8, the
barrel's swing side to side 4.9 cm, the planted hooves moving 2 to 4 cm/s on its bake at the island's pace; against the published walk (Rhodin et
al. 2022, Animals 12: 3053: the head's vertical range 105 to 117 mm, the withers' 27 to 33, the pelvis' 68 to 79).

What is done here, the horse alone (the rider is built after, as before, by wyoming_riders.py):
1. The new file is imported beside Henry's, its hair-strand meshes (194k triangles of loose strands) dropped, and scaled
   and placed so its withers and its ground meet Henry's on the walk's first frame, in Henry's model units, so every
   measure after (the unit, the seat, the stride, the rider) runs as before.
2. Henry's saddle, bridle, mane and tail are carried onto it by a thin-plate spline (warp()) from landmarks matched on
   the two bodies (rays from the trunk's, the neck's and the head's middle lines, at the same fractions along each,
   in sixteen directions; and the tail's joints), then each point held at its own distance off the new skin
   (holding the straps and the saddle's tree on it). They are skinned to the new rig: the saddle, the bridle and the
   mane by the weights of the nearest point of the new body, the tail carried bone by bone (each point where it lay in
   its bone's frame, Henry's Tail_00..04 to the new Tail1..5, with his weights), the stirrups to two
   bones added under a saddle bone (BN_Saddle, Henry's names for the stirrups, BN_L_Stirrup_048_051 and
   BN_R_Stirrup_049_052); the saddle bone follows the back's skin under the saddle (a rigid fit on every frame: the rig's
   spine bones twist more than the skin over them).
3. The new rig's bones that wyoming_riders.py and the rider look for are given Henry's names: the withers' bone
   BN_Spine_03_05_05, the neck's five BN_Neck_0k_n_n, the head BN_Head_00_016_015, the hind hooves' BN_L_Toe_2_034_x and
   BN_R_Toe_2_039_x. Its walk is cut to one cycle, from the clip's frame 17 where the back is straightest, and named
   "Skeleton|Walk".
4. The tail's swish quietened to TAIL_KEEP of its swing (the clip swings it 40 cm side to side at its tip), and its
   carriage let down by TAIL_DROOP (the clip carries it out at 47 degrees below the horizontal; now 79, Henry's 81).
5. coat(): the coat's maps from the new texture (a dapple grey): R its fine hair over a small blur (the dapples divided
   out), G a tobiano's white drawn in the texture from the body's own shape (for the paint), B none.
6. decimate_soft(): the body decimated to BODY_KEEP and given the normals of the whole mesh smoothed SOFT_STEPS times
   (the decimation sharpened the sculpt's small dents, which drew as dents on the neck and shoulder at a close pass).
7. legs(): COLOR_0.g (which leg) by the limb each vertex's main bone hangs from (this horse's first frame plants its off
   fore behind the seat's point and its near hind on the midline, where the bake's split by place mislabels them).
"""
from __future__ import annotations

SRC_NAME = "pipeline/terrain_cache/source/sketchfab/horse-c676/model.glb"
SOURCE = ("Horse_walking by majidakbarimoganjogi, CC BY 4.0, sketchfab c676020209c44f71bd4b1b83bba5585c; "
          "tack, mane and tail from Horse by Henry S (henry_7), CC BY 4.0, sketchfab a6f860e43e364619bccb174a1ac7d0c9")
# the body's share kept by the decimation (43,280 triangles to about 9,300: with the tack under Henry's 16,169)
BODY_KEEP = 0.215
# the tail's swing kept, about its mean over the cycle
TAIL_KEEP = 0.35
# degrees the tail's carriage is let down at its root, its next joint and the one after (the clip carries it out at about
# 47 degrees below the horizontal, an alert horse's; Henry S's walk hung it at about 81, a quiet horse's at a walk)
TAIL_DROOP = (25.0, 12.0, 6.0)
# the body's shading: its normals taken from the whole mesh smoothed this many times (a Laplacian step of half each),
# so the sculpt's small dents, sharpened by the decimation, do not draw as dents at a close pass (0: the mesh's own)
SOFT_STEPS = int(__import__("os").environ.get("HORSE_SOFT", "4"))


def swap(root, arm_h, by_h):
    """Henry's armature and parts in, the new horse's out: (armature, {horse, hair, saddle, bridle})."""
    import math

    import bpy
    import mathutils
    import numpy as np
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree

    scene = bpy.context.scene
    before = set(bpy.data.objects.keys())
    acts_before = set(bpy.data.actions.keys())
    bpy.ops.import_scene.gltf(filepath=str(root / SRC_NAME), guess_original_bind_pose=False)
    new = [o for o in bpy.data.objects if o.name not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    top = next(o for o in new if o.parent is None and o.type == "EMPTY")
    body = next(o for o in new if o.type == "MESH" and o.data.materials and o.data.materials[0].name == "Material_4401")
    for o in new:
        if o.type == "MESH" and o is not body:
            bpy.data.objects.remove(o, do_unlink=True)
    act = next(bpy.data.actions[a] for a in bpy.data.actions.keys() if a not in acts_before)
    arm.animation_data.action = act
    # the cycle starts where the back and the head are straightest (the rider is built on the first frame at the
    # midline): every key moved back by that many frames, the cycle then cut to frames 0 to 24 below
    def xs(f):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        return abs((arm.matrix_world @ arm.pose.bones["CATRigSpine4_05"].head).x) + 0.3 * abs((arm.matrix_world @ arm.pose.bones["CATRigHead_013"].head).x)
    shift = min(range(24), key=xs)
    for fc in _fcurves(act):
        for kp in fc.keyframe_points:
            kp.co[0] -= shift
            kp.handle_left[0] -= shift
            kp.handle_right[0] -= shift
        fc.update()
    print("SWAP the cycle starts at the clip's frame", shift)
    # the tail's swish quietened to TAIL_KEEP of its swing about its mean (the clip's tail flies out sideways, 40 cm at
    # its tip; a horse's tail at a slow walk sways with the hips)
    # (and its carriage let down by TAIL_DROOP: a turn about the horse's side to side axis, in each bone's rest frame)
    Mw3 = arm.matrix_world.to_3x3()
    t_dir = (arm.matrix_world @ arm.data.bones["CATRigTail5_029"].tail_local) - (arm.matrix_world @ arm.data.bones["CATRigTail1_025"].head_local)
    side = t_dir.cross(mathutils.Vector((0, 0, -1))).normalized()
    for i_, b_ in enumerate(("CATRigTail1_025", "CATRigTail2_026", "CATRigTail3_027", "CATRigTail4_028", "CATRigTail5_029")):
        droop = TAIL_DROOP[i_] if i_ < len(TAIL_DROOP) else 0.0
        ax = ((Mw3 @ arm.data.bones[b_].matrix_local.to_3x3()).inverted() @ side).normalized()
        D = mathutils.Quaternion(ax, math.radians(droop))
        path = f'pose.bones["{b_}"].rotation_quaternion'
        fcs = sorted((fc for fc in _fcurves(act) if fc.data_path == path), key=lambda fc: fc.array_index)
        if len(fcs) != 4:
            continue
        frames = list(range(-2, 27))
        qs = [mathutils.Quaternion([fc.evaluate(f) for fc in fcs]).normalized() for f in frames]
        mean = mathutils.Quaternion((0, 0, 0, 0))
        for q in qs[2:26]:
            mean = mean + (q if mean.dot(q) >= 0 else -q)
        mean.normalize()
        for fc, comp in zip(fcs, range(4)):
            fc.keyframe_points.clear()
        for f, q in zip(frames, qs):
            q2 = D @ mean.slerp(q if mean.dot(q) >= 0 else -q, TAIL_KEEP)
            for fc in fcs:
                fc.keyframe_points.insert(f, q2[fc.array_index], options={"FAST"})
        for fc in fcs:
            fc.update()
    scene.frame_set(0)
    bpy.context.view_layer.update()

    def posed(o):
        dg = bpy.context.evaluated_depsgraph_get()
        e = o.evaluated_get(dg)
        m = e.to_mesh()
        P = np.array([tuple(o.matrix_world @ v.co) for v in m.vertices])
        F = [tuple(p.vertices) for p in m.polygons]
        e.to_mesh_clear()
        return P, F

    def bone_w(a, n, tail=False):
        b = a.pose.bones[n]
        return np.array(a.matrix_world @ (b.tail if tail else b.head))

    # ---- scale and place: the withers (the body's top over the withers' bone, near the midline) and the ground
    def withers_of(P, wy):
        band = P[(np.abs(P[:, 1] - wy) < 0.05 * (P[:, 2].max() - P[:, 2].min())) & (np.abs(P[:, 0]) < 0.06 * (P[:, 2].max() - P[:, 2].min()))]
        return float(band[:, 2].max())
    Ph, _ = posed(by_h["horse"])
    hn = [b.name for b in arm_h.data.bones]
    H = lambda p: next(n for n in hn if n.startswith(p))  # noqa: E731
    wy_h = bone_w(arm_h, H("BN_Spine_03"))[1]
    gh = float(Ph[:, 2].min())
    wh = withers_of(Ph, wy_h) - gh
    Pn, _ = posed(body)
    wy_n = bone_w(arm, "CATRigRibcage_07")[1]
    gn = float(Pn[:, 2].min())
    wn = withers_of(Pn, wy_n) - gn
    s = wh / wn
    # scale about the world origin, then move the withers' y and the ground onto Henry's
    top.scale = top.scale * s
    bpy.context.view_layer.update()
    Pn, Fn = posed(body)
    dy = wy_h - bone_w(arm, "CATRigRibcage_07")[1]
    dz = gh - float(Pn[:, 2].min())
    top.location = top.location + mathutils.Vector((0.0, dy, dz))
    bpy.context.view_layer.update()
    Pn, Fn = posed(body)
    Ph, Fh = posed(by_h["horse"])
    print("SWAP scale %.4f withers henry %.3f new %.3f (units)" % (s, wh, withers_of(Pn, wy_h) - gh))

    # ---- landmarks: rays from each body's middle lines at matched fractions
    bvh_h = BVHTree.FromPolygons([tuple(p) for p in Ph], Fh)
    bvh_n = BVHTree.FromPolygons([tuple(p) for p in Pn], Fn)
    muz_h = Ph[np.argmin(Ph[:, 1])]
    muz_n = Pn[np.argmin(Pn[:, 1])]
    lines = {
        "h": [[H("BN_Tail_00"), H("BN_Pelvis"), H("BN_Spine_00"), H("BN_Spine_01"), H("BN_Spine_02"), H("BN_Spine_03")],
              [H("BN_Spine_03"), H("BN_Neck_01_07_07"), H("BN_Neck_02"), H("BN_Neck_03"), H("BN_Head_00")],
              [H("BN_Head_00"), None]],
        "n": [["CATRigTail1_025", "CATRigSpine1_02", "CATRigSpine2_03", "CATRigSpine3_04", "CATRigSpine4_05", "CATRigSpine5_06", "CATRigRibcage_07"],
              ["CATRigRibcage_07", "CATRigSpine2_09", "CATRigSpine3_010", "CATRigSpine4_011", "CATRigSpine5_012", "CATRigHead_013"],
              ["CATRigHead_013", None]],
    }

    def poly(a, names, muz):
        return np.array([bone_w(a, n) if n else muz for n in names])

    def along(pl, t):
        seg = np.linalg.norm(np.diff(pl, axis=0), axis=1)
        c = np.concatenate([[0], np.cumsum(seg)]) / max(seg.sum(), 1e-9)
        i = min(np.searchsorted(c, t, side="right") - 1, len(seg) - 1)
        f = (t - c[i]) / max(c[i + 1] - c[i], 1e-9)
        p = pl[i] + (pl[i + 1] - pl[i]) * f
        d = pl[i + 1] - pl[i]
        return p, d / max(np.linalg.norm(d), 1e-9)

    def hit(bvh, o, d):
        r = bvh.ray_cast(mathutils.Vector(o), mathutils.Vector(d))
        return None if r[0] is None else np.array(r[0])

    def centre(bvh, p, X, N):
        # the cross-section's middle: halfway between the surface above and below, and left and right
        c = np.array(p, float)
        for ax in (N, X):
            a, b = hit(bvh, c, ax), hit(bvh, c, -ax)
            if a is not None and b is not None:
                c = c + ax * (np.dot(a - c, ax) + np.dot(b - c, ax)) / 2
        return c

    src, dst = [], []
    counts = (12, 7, 5)
    for gi in range(3):
        plh = poly(arm_h, lines["h"][gi], muz_h)
        pln = poly(arm, lines["n"][gi], muz_n)
        for k in range(counts[gi]):
            t = (k + 0.5) / counts[gi]
            ph, th = along(plh, t)
            pn, tn = along(pln, t)
            out = []
            for p, tg, bvh in ((ph, th, bvh_h), (pn, tn, bvh_n)):
                X = np.array([1.0, 0, 0]) - tg * tg[0]
                X /= np.linalg.norm(X)
                N = np.cross(tg, X)
                if N[2] < 0:
                    N = -N
                c = centre(bvh, p, X, N)
                out.append((c, X, N))
            for j in range(16):
                a = j / 16 * 2 * np.pi
                hs = [hit(bvh, c, np.cos(a) * N + np.sin(a) * X) for (c, X, N), bvh in zip(out, (bvh_h, bvh_n))]
                if hs[0] is not None and hs[1] is not None:
                    src.append(hs[0])
                    dst.append(hs[1])
            src.append(out[0][0])
            dst.append(out[1][0])
    # the tail's joints, at matched fractions of each chain
    th_ = poly(arm_h, [H("BN_Tail_00"), H("BN_Tail_01"), H("BN_Tail_02"), H("BN_Tail_03"), H("BN_Tail_04_065_071")], None)
    th_ = np.vstack([th_, bone_w(arm_h, H("BN_Tail_04_065_071"), tail=True)])
    tn_ = poly(arm, ["CATRigTail1_025", "CATRigTail2_026", "CATRigTail3_027", "CATRigTail4_028", "CATRigTail5_029"], None)
    tn_ = np.vstack([tn_, bone_w(arm, "CATRigTail5_029", tail=True)])
    for k in range(9):
        t = k / 8
        src.append(along(th_, t)[0])
        dst.append(along(tn_, t)[0])
    src, dst = np.array(src), np.array(dst)
    print("SWAP landmarks", len(src))

    # ---- the thin-plate spline (3-D: phi(r) = r) from Henry's frame-0 body to the new one's
    n = len(src)
    K = np.linalg.norm(src[:, None] - src[None], axis=-1)
    Pm = np.hstack([np.ones((n, 1)), src])
    lam = 1e-3 * float(np.mean(K))
    A = np.zeros((n + 4, n + 4))
    A[:n, :n] = K + lam * np.eye(n)
    A[:n, n:] = Pm
    A[n:, :n] = Pm.T
    rhs = np.zeros((n + 4, 3))
    rhs[:n] = dst
    sol = np.linalg.solve(A, rhs)

    def warp(Q):
        Kq = np.linalg.norm(Q[:, None] - src[None], axis=-1)
        return Kq @ sol[:n] + np.hstack([np.ones((len(Q), 1)), Q]) @ sol[n:]
    print("SWAP landmark residual (units) %.3f" % float(np.abs(warp(src) - dst).max()))

    # held off the new skin at the distance each point was off Henry's (within 0.6 dm; eased out to 1.2 dm)
    U = (Ph[:, 2].max() - gh) / 15.2  # about a decimetre
    def hold(Q0, Q1):
        out = Q1.copy()
        for i in range(len(Q0)):
            ch = bvh_h.find_nearest(mathutils.Vector(Q0[i]))
            cn = bvh_n.find_nearest(mathutils.Vector(Q1[i]))
            if ch[0] is None or cn[0] is None:
                continue
            dh = (mathutils.Vector(Q0[i]) - ch[0]).dot(ch[1])
            if abs(dh) > 1.2 * U:
                continue
            want = np.array(cn[0] + cn[1] * dh)
            f = 1.0 - min(1.0, max(0.0, (abs(dh) - 0.6 * U) / (0.6 * U)))
            out[i] = Q1[i] + (want - Q1[i]) * f
        return out

    # ---- the new rig's names that wyoming_riders.py and the rider look for
    rename = {"CATRigRibcage_07": "BN_Spine_03_05_05", "CATRigSpine1_08": "BN_Neck_00_06_06", "CATRigSpine2_09": "BN_Neck_01_07_07",
              "CATRigSpine3_010": "BN_Neck_02_011_011", "CATRigSpine4_011": "BN_Neck_03_012_012", "CATRigSpine5_012": "BN_Neck_04_013_013",
              "CATRigHead_013": "BN_Head_00_016_015", "CATRigLLegDigit11_034": "BN_L_Toe_2_034_034", "CATRigRLegDigit11_039": "BN_R_Toe_2_039_039"}
    for a, b in rename.items():
        arm.data.bones[a].name = b
    tail_bones = ["CATRigTail1_025", "CATRigTail2_026", "CATRigTail3_027", "CATRigTail4_028", "CATRigTail5_029"]

    # ---- the saddle's bone (BN_Saddle): the back's own motion under the saddle, a rigid fit (Kabsch) of the new
    # body's skin there on every frame to its place on the first; the saddle, its stirrups and the rider ride it. (The
    # rig's spine bones twist far more than the skin over them: the one under the saddle rolls 19 degrees over the cycle
    # where the skin rolls 13.)
    Ps, Fs = posed(by_h["saddle"])
    Ps_n = warp(Ps)
    smid = Ps_n.mean(0)
    top_z = float(Ps_n[:, 2].max())
    Pb0, _ = posed(body)
    sel = np.where((np.abs(Pb0[:, 1] - smid[1]) < 3.0 * U) & (Pb0[:, 2] > top_z - 4.0 * U) & (np.abs(Pb0[:, 0] - smid[0]) < 3.5 * U))[0]
    A0 = Pb0[sel]
    ca = A0.mean(0)
    fits = {}
    for f in range(-2, 27):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        B0 = posed(body)[0][sel]
        cb = B0.mean(0)
        Hm = (A0 - ca).T @ (B0 - cb)
        u_, _, vt = np.linalg.svd(Hm)
        dd = np.sign(np.linalg.det(vt.T @ u_.T))
        R = vt.T @ np.diag([1, 1, dd]) @ u_.T
        T = np.eye(4)
        T[:3, :3] = R
        T[:3, 3] = cb - R @ ca
        fits[f] = mathutils.Matrix(T.tolist())
    scene.frame_set(0)
    bpy.context.view_layer.update()
    seat_bone = "BN_Saddle"
    Ma = arm.matrix_world.copy()
    Mi = Ma.inverted()
    stir = {}
    for s_ in ("L", "R"):
        nm = H(f"BN_{s_}_Stirrup")
        hw = warp(np.array([bone_w(arm_h, nm), bone_w(arm_h, nm, tail=True)]))
        stir[s_] = (nm, hw)
    bpy.context.view_layer.objects.active = arm
    for o in bpy.context.view_layer.objects:
        o.select_set(o is arm)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    sb = eb.new(seat_bone)
    sb.head = Mi @ mathutils.Vector((float(smid[0]), float(smid[1]), top_z))
    sb.tail = Mi @ mathutils.Vector((float(smid[0]), float(smid[1]) - 2.0 * U, top_z))
    for s_, (nm, hw) in stir.items():
        b = eb.new(nm)
        b.head = Mi @ mathutils.Vector(hw[0])
        b.tail = Mi @ mathutils.Vector(hw[1])
        b.parent = sb
        b.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()
    pb = arm.pose.bones[seat_bone]
    pb.rotation_mode = "QUATERNION"
    Rb = arm.data.bones[seat_bone].matrix_local.copy()
    for f, T in fits.items():
        pb.matrix_basis = Rb.inverted() @ (Mi @ T @ Ma) @ Rb
        pb.keyframe_insert("location", frame=f)
        pb.keyframe_insert("rotation_quaternion", frame=f)
    rolls = [abs(math.degrees(fits[f].to_euler("XYZ")[1])) for f in range(24)]
    print("SWAP saddle bone: %d skin points, its roll up to %.1f degrees" % (len(sel), max(rolls)))
    scene.frame_set(0)
    bpy.context.view_layer.update()

    # ---- weights: the nearest point of the new body (its vertex's own), the tail along its bones, the stirrups kept
    body_groups = {g.index: g.name for g in body.vertex_groups}
    Pn, Fn = posed(body)
    kd = KDTree(len(Pn))
    for i, p in enumerate(Pn):
        kd.insert(p, i)
    kd.balance()
    bw = [[(body_groups[g.group], g.weight) for g in v.groups if g.weight > 0.01] for v in body.data.vertices]
    # the tail: carried bone by bone (Henry's Tail_00..04 to the new Tail1..5), each point kept where it lies in its
    # bones' frames (Y along the bone, scaled by the bones' lengths; X the horse's left square to it), with his weights
    h_tail = [H("BN_Tail_00"), H("BN_Tail_01"), H("BN_Tail_02"), H("BN_Tail_03"), H("BN_Tail_04_065_071")]

    def bframe(a, b):
        h, t = bone_w(a, b), bone_w(a, b, tail=True)
        y = t - h
        ln = float(np.linalg.norm(y))
        y = y / ln
        x = np.array([1.0, 0, 0]) - y * y[0]
        x /= np.linalg.norm(x)
        return h, np.stack([x, y, np.cross(x, y)], 1), ln
    fh = [bframe(arm_h, b) for b in h_tail]
    fn = [bframe(arm, b) for b in tail_bones]
    tmap = {b: i for i, b in enumerate(h_tail)}

    def tail_place(p0, hw_):
        acc, ws, wt_new = np.zeros(3), 0.0, {}
        for nm_, wt in hw_.items():
            i = tmap.get(nm_)
            if i is None:
                wt_new["CATRigPelvis_01"] = wt_new.get("CATRigPelvis_01", 0) + wt
                continue
            (hh, Rh, lh), (hn, Rn, ln) = fh[i], fn[i]
            loc = Rh.T @ (p0 - hh)
            loc[1] *= ln / lh
            acc += wt * (hn + Rn @ loc)
            ws += wt
            wt_new[tail_bones[i]] = wt_new.get(tail_bones[i], 0) + wt
        return acc / max(ws, 1e-9), list(wt_new.items())

    # (per bone at frame 0: world <- arm @ pose @ rest^-1 @ arm^-1, as the rider's bind)
    deform = {}

    def D(bone):
        if bone not in deform:
            deform[bone] = Ma @ arm.pose.bones[bone].matrix @ arm.data.bones[bone].matrix_local.inverted() @ Mi
        return deform[bone]

    out = {"horse": body}
    for key in ("saddle", "bridle", "hair"):
        src_o = by_h[key]
        Q0, F0 = posed(src_o)
        Q1 = hold(Q0, warp(Q0))
        groups = {g.index: g.name for g in src_o.vertex_groups}
        # its own mesh, the evaluated topology (the same as its data's: the armature modifier keeps it)
        me = src_o.data.copy()
        me.name = key
        o = bpy.data.objects.new(key, me)
        bpy.context.collection.objects.link(o)
        # (the copied mesh keeps Henry's weights by group index: name the groups as his, then clear them and their weights)
        for gi_ in range(len(groups)):
            o.vertex_groups.new(name=groups.get(gi_, f"g{gi_}"))
        o.vertex_groups.clear()
        o.modifiers.clear()
        vg = {}
        cache = {}
        for i, v in enumerate(me.vertices):
            hw_ = {groups[g.group]: g.weight for g in src_o.data.vertices[i].groups if g.weight > 0.001}
            tot = sum(hw_.values()) or 1.0
            stir_w = sum(w for nm_, w in hw_.items() if "Stirrup" in nm_) / tot
            tail_share = sum(w for nm_, w in hw_.items() if "Tail" in nm_) / tot
            p = Q1[i]
            if key == "hair" and tail_share > 0.5:
                p, w = tail_place(Q0[i], hw_)
            else:
                _, j, _ = kd.find(p)
                w = bw[j] or [(seat_bone, 1.0)]
                if key == "saddle":
                    if stir_w > 0.01:
                        w = [(nm_, wt / tot) for nm_, wt in hw_.items() if "Stirrup" in nm_] + [(seat_bone, 1.0 - stir_w)]
                    else:
                        w = [(seat_bone, 1.0)] if np.linalg.norm(p - smid) < 6 * U else w
            w = sorted(w, key=lambda x: -x[1])[:4]
            t_ = sum(x[1] for x in w)
            w = [(b_, x / t_) for b_, x in w if x > 0]
            for b_, x in w:
                if b_ not in vg:
                    vg[b_] = o.vertex_groups.new(name=b_)
                vg[b_].add([i], float(x), "REPLACE")
            k_ = tuple(sorted((b_, round(x, 4)) for b_, x in w))
            if k_ not in cache:
                m = mathutils.Matrix(((0, 0, 0, 0),) * 4)
                for b_, x in k_:
                    m = m + D(b_) * x
                cache[k_] = m.inverted()
            v.co = cache[k_] @ mathutils.Vector(p)
        o.parent = arm
        o.matrix_parent_inverse = arm.matrix_world.inverted()
        o.matrix_world = mathutils.Matrix.Identity(4)
        md = o.modifiers.new("arm", "ARMATURE")
        md.object = arm
        out[key] = o
        print("SWAP", key, len(me.vertices), "vertices; bones", sorted(vg)[:8])

    # ---- Henry's horse out, its action out; the new walk cut to its first cycle and named as Henry's was
    henry_objs = [o for o in bpy.data.objects if o.name in before]
    henry_data = [o.data for o in henry_objs if o.type == "MESH"]
    for o in henry_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    for d in henry_data:
        if d.users == 0:
            bpy.data.meshes.remove(d)
    for a in list(bpy.data.actions):
        if a is not act:
            bpy.data.actions.remove(a)
    for fc in _fcurves(act):
        kp = fc.keyframe_points
        for i in range(len(kp) - 1, -1, -1):
            if kp[i].co[0] > 26.01 or kp[i].co[0] < -2.01:
                kp.remove(kp[i])
    act.name = "Skeleton|Walk"
    for key, o in out.items():
        o.name = key
        o.data.name = key
    bpy.context.view_layer.update()
    scene.frame_set(0)
    return arm, out, {"seat_bone": seat_bone, "scale": s}


def decimate_soft(o, ratio, decimate, bpy):
    """Decimate the body (the bake's decimate) and give it the normals of the whole mesh smoothed SOFT_STEPS times."""
    if SOFT_STEPS <= 0:
        decimate(o, ratio)
        return
    src = o.copy()
    src.data = o.data.copy()
    bpy.context.scene.collection.objects.link(src)
    for m in list(src.modifiers):
        src.modifiers.remove(m)
    sm = src.modifiers.new("soft", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = SOFT_STEPS
    decimate(o, ratio)
    bpy.context.view_layer.objects.active = o
    dt = o.modifiers.new("nrm", "DATA_TRANSFER")
    dt.object = src
    dt.use_loop_data = True
    dt.data_types_loops = {"CUSTOM_NORMAL"}
    dt.loop_mapping = "POLYINTERP_NEAREST"
    with bpy.context.temp_override(object=o):
        bpy.ops.object.modifier_move_to_index(modifier="nrm", index=0)
        bpy.ops.object.modifier_apply(modifier="nrm")
    me = src.data
    bpy.data.objects.remove(src)
    bpy.data.meshes.remove(me)
    print("SOFT body normals from the whole mesh smoothed %d times" % SOFT_STEPS)


def legs(hb, arm, seat_y, knee, Pb, np):
    """COLOR_0.g, which leg ((k + 0.5) / 4: near fore, off fore, near hind, off hind; 0 off the legs), by the limb its
    vertex's main bone hangs from rather than by where the vertex stands on the cycle's first frame: this horse plants
    its off fore behind the seat's point there and its near hind on the midline, so the bake's split by place gave 18
    of the off hind's sole points to the other two hooves (the socks' colour went with them)."""
    names = {g.index: g.name for g in hb.vertex_groups}
    Mw = arm.matrix_world
    side = {}

    def limb(bn):
        if bn not in side:
            b = arm.data.bones.get(bn)
            root = None
            while b is not None and abs((Mw @ b.head_local).x) > 0.5:  # (model units; the spine's bones lie on the midline)
                root, b = b, b.parent
            if root is None:
                side[bn] = 0.0
            else:
                h = Mw @ root.head_local
                side[bn] = ((0 if h.y < seat_y else 2) + (0 if h.x > 0 else 1) + 0.5) / 4
        return side[bn]
    out = np.zeros(len(Pb))
    for k, v in enumerate(hb.data.vertices):
        if Pb[k, 2] >= knee * 1.25 or not len(v.groups):
            continue
        g = max(v.groups, key=lambda g: g.weight)
        out[k] = limb(names[g.group])
    return out


def _fcurves(act):
    """An action's F-curves (Blender 4.4+ keeps them in layered slots)."""
    try:
        return list(act.fcurves)
    except AttributeError:
        out = []
        for layer in act.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    out.extend(bag.fcurves)
        return out


def coat(body, posed_P, np, bpy, unit):
    """The coat's maps (R the hair's fine light and dark, G a tobiano's white, B none) from the new body's texture."""
    nt = body.data.materials[0].node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    base_img = next(l.from_node.image for l in nt.links if l.to_socket == bsdf.inputs["Base Color"] and l.from_node.type == "TEX_IMAGE")
    w, h_ = base_img.size
    px = np.array(base_img.pixels[:], dtype=np.float32).reshape(h_, w, 4)[..., :3]
    lin = np.where(px <= 0.04045, px / 12.92, ((px + 0.055) / 1.055) ** 2.4)
    lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)

    def blur(a, r):
        for _ in range(3):
            c = np.cumsum(np.pad(a, ((r + 1, r), (0, 0)), mode="edge"), 0)
            a = (c[2 * r + 1:] - c[:-2 * r - 1]) / (2 * r + 1)
            c = np.cumsum(np.pad(a, ((0, 0), (r + 1, r)), mode="edge"), 1)
            a = (c[:, 2 * r + 1:] - c[:, :-2 * r - 1]) / (2 * r + 1)
        return a
    # the dapples are a few centimetres across; the hair's grain finer: divided by a blur of about a dapple
    r = max(2, w // 256)
    detail = np.clip(lum / np.maximum(blur(lum, r), 1e-3), 0.6, 1.5)
    detail = np.clip(detail * 0.5, 0, 1)
    # the tobiano's white: drawn in the texture from where each texel lies on the body at the first frame
    white = np.zeros((h_, w), np.float32)
    me = body.data
    uvl = me.uv_layers.active.data
    P = posed_P
    ground = P[:, 2].min()
    rng = np.random.default_rng(7)
    cent = rng.uniform(-1, 1, (6, 3))

    def pattern(p):
        q = (p - np.array([0, 0, ground])) * unit  # metres
        hgt = q[:, 2]
        # broad patches across the topline and down the sides, the legs white below the forearm and gaskin, the head dark
        v = np.zeros(len(q))
        for c in cent:
            cc = np.array([c[0] * 0.3, c[1] * 0.9, 0.9 + c[2] * 0.4])
            v += np.exp(-np.sum(((q - cc) / np.array([0.5, 0.35, 0.45])) ** 2, axis=1))
        v += np.clip((0.55 - hgt) / 0.25, 0, 1)
        v -= np.clip((-q[:, 1] - 0.75) / 0.2, 0, 1) * np.clip((hgt - 1.2) / 0.2, 0, 1) * 2  # the head and the upper neck stay dark
        return np.clip((v - 0.55) / 0.12, 0, 1)
    for poly in me.polygons:
        vs = list(poly.vertices)
        ls = list(poly.loop_indices)
        for t in range(1, len(vs) - 1):
            tri = (0, t, t + 1)
            uv = np.array([tuple(uvl[ls[k]].uv) for k in tri]) * np.array([w, h_])
            pp = P[[vs[k] for k in tri]]
            x0, y0 = np.floor(uv.min(0)).astype(int)
            x1, y1 = np.ceil(uv.max(0)).astype(int)
            if x1 - x0 > w // 2 or y1 - y0 > h_ // 2:
                continue
            xs, ys = np.meshgrid(np.arange(max(0, x0), min(w, x1 + 1)), np.arange(max(0, y0), min(h_, y1 + 1)))
            if xs.size == 0:
                continue
            a, b, c = uv
            den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
            if abs(den) < 1e-9:
                continue
            l0 = ((b[1] - c[1]) * (xs + 0.5 - c[0]) + (c[0] - b[0]) * (ys + 0.5 - c[1])) / den
            l1 = ((c[1] - a[1]) * (xs + 0.5 - c[0]) + (a[0] - c[0]) * (ys + 0.5 - c[1])) / den
            l2 = 1 - l0 - l1
            ins = (l0 >= -0.02) & (l1 >= -0.02) & (l2 >= -0.02)
            if not ins.any():
                continue
            q = l0[ins][:, None] * pp[0] + l1[ins][:, None] * pp[1] + l2[ins][:, None] * pp[2]
            white[ys[ins], xs[ins]] = pattern(q)
    out = np.dstack([detail, blur(white, 2), np.zeros_like(detail), np.ones_like(detail)]).astype(np.float32)
    s = 2 if w >= 2048 else 1
    tex = bpy.data.images.new("coat", w // s, h_ // s, alpha=True, float_buffer=False)
    tex.colorspace_settings.name = "Non-Color"
    small = out.reshape(h_ // s, s, w // s, s, 4).mean((1, 3))
    tex.pixels.foreach_set(small.ravel())
    tex.file_format = "WEBP"
    for n_ in list(nt.nodes):
        if n_.type == "NORMAL_MAP" or (n_.type == "TEX_IMAGE" and n_.image.name != base_img.name):
            nt.nodes.remove(n_)
    tn = next(n_ for n_ in nt.nodes if n_.type == "TEX_IMAGE" and n_.image.name == base_img.name)
    tn.image = tex
    print("COAT", w, h_, "white share %.2f" % float((white > 0.5).mean()))
