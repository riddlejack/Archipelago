"""Wheels: a tyre with its tread and its bulge, a barrel, a face with real spokes, a brake disc behind them.

Made at a radius of one unit of tyre, 0.33 m, axle along x with the outside at x = 0 and the wheel standing inward from it. The page
scales them to each car. One wheel is one mesh, and a car has four of it.
"""
import numpy as np

from vehicles_shape import CS, M, lathe, mf, poly, box

R = 0.33
# name: rim radius as a share of the tyre's, spokes, how they look, width
WHEELS = {
    "w_five": dict(rim=.66, n=5, a=.115, b=.075, dish=.030, tint="alloy", twin=0),
    "w_ten": dict(rim=.67, n=10, a=.045, b=.032, dish=.022, tint="alloy", twin=0),
    "w_twin": dict(rim=.69, n=5, a=.040, b=.036, dish=.030, tint="alloy", twin=.085),
    "w_dark": dict(rim=.70, n=7, a=.060, b=.040, dish=.026, tint="gloss", twin=0),
    "w_cover": dict(rim=.62, n=9, a=.070, b=.105, dish=.012, tint="alloy", twin=0, cover=True),
    "w_steel": dict(rim=.62, n=0, dish=.055, tint="steel", twin=0),
    "w_hub": dict(rim=.575, n=0, dish=.045, tint="alloy", twin=0),
    "w_truck": dict(rim=.60, n=0, dish=-.09, tint="white", twin=0, truck=True, wide=.80),
}


def tyre(rim, w, seg, near):
    r0, h = rim * R, R
    prof = [(r0 - .004, -.018), (r0 + .006, -.008), (r0 + .012, -.004), ((r0 + h) / 2, .004), (h - .040, .002), (h - .024, -.004), (h - .010, -.016), (h - .002, -.032), (h, -.046)]
    if near:
        prof = [(r0 - .004, -.018), (r0 + .004, -.010), (r0 + .012, -.003), ((r0 + h) / 2, .004), (h - .042, .0040), (h - .032, .0015), (h - .020, -.006), (h - .010, -.0165), (h - .003, -.031), (h - .0005, -.046)]
        for c in (.33, .67):  # grooves round the tread
            x = -w * c
            prof += [(h, x + .007), (h - .007, x + .0045), (h - .007, x - .0045), (h, x - .007)]
        prof += [(h - .0005, -w + .046), (h - .006, -w + .024)]
    back = [(h - .020, -w + .006), ((r0 + h) / 2, -w - .003), (r0, -w + .015)]
    return lathe([(r, x) for r, x in prof + back] + [(r0 - .006, -w + .02), (r0 - .006, -.02)], seg)


def make(name):
    import vehicles as V
    s = WHEELS[name]; w = .215 * s.get("wide", 1); levels = []
    for lod in (2, 1):
        near = lod == 2; seg = 48 if near else 28; fine = 36 if near else 16; rr = s["rim"] * R
        parts = [(tyre(s["rim"], w, seg, near), "rubber")]
        lip = [(rr + .003, -.006), (rr + .004, -.001), (rr - .006, -.002), (rr - .012, -.010)]
        barrel = lip + [(rr - .016, -.05), (rr - .030, -.10), (rr - .022, -w + .02), (rr - .016, -w + .015), (rr - .004, -w + .015), (rr - .004, -.02)] if near else \
            [(rr + .003, -.004), (rr - .012, -.006), (rr - .024, -.10), (rr - .012, -w + .02), (rr - .002, -w + .02), (rr - .002, -.02)]
        parts.append((lathe(barrel, seg if near else fine), s["tint"]))
        inner = rr - .010
        if s["n"]:
            d = s["dish"]
            face = [(0, -.012 - d * .1), (.03, -.012 - d * .1), (.055, -.010 - d), (inner * .55, -.008 - d * .9), (inner * .85, -.006 - d * .35), (inner + .004, -.008)]
            thick = .024 if not s.get("cover") else .010
            solid = lathe(face + [(r, x - thick - (.020 if r < .06 else 0)) for r, x in face[::-1]], fine)
            cut = [CS.circle(.052, 24)]
            for i in range(s["n"]):
                a = 2 * np.pi * i / s["n"] + .3
                for e in ((-1, 1) if s["twin"] else (0,)):
                    k = e * s["twin"]
                    p = np.array([[.02, -s["a"] / 2 * .33 * 2], [inner + .01, -s["b"] / 2 * .33 * 2 + k * R], [inner + .01, s["b"] / 2 * .33 * 2 + k * R], [.02, s["a"] / 2 * .33 * 2]])
                    c, q = np.cos(a), np.sin(a)
                    cut.append(CS([p @ np.array([[c, q], [-q, c]])]))
            plan = CS.batch_boolean(cut, mf.OpType.Add)
            if near:
                plan = plan.offset(.006, mf.JoinType.Round, quality=12).offset(-.012, mf.JoinType.Round, quality=12).offset(.006, mf.JoinType.Round, quality=12)
            # in the plane of the wheel: (y, z) along x
            web = plan.extrude(.3).transform(np.array([[0, 0, 1, -.25], [1, 0, 0, 0], [0, 1, 0, 0]], float))
            parts.append((solid ^ web, s["tint"]))
            if near:
                # the edges of the spokes a little proud, so that they have two faces to catch light with
                parts.append((lathe([(0, -.008), (.018, -.008), (.024, -.012), (.024, -.03), (0, -.03)], 20), "steel" if s["tint"] == "gloss" else "alloy"))
                for i in range(5):
                    a = 2 * np.pi * i / 5 + .3 + np.pi / 5
                    parts.append((M.cylinder(.012, .0085, .0085, 6).rotate((0, 90, 0)).translate((-.024 - d, np.cos(a) * .040, np.sin(a) * .040)), "steel"))
        else:
            d = s["dish"]
            deep = -.03 - max(d, .02)
            if s.get("truck"):  # hub and nuts stand out, or lie deep in the hind ones
                face = [(0, -.03), (.05, -.03), (.052, -.06), (.085, -.075), (.115, -.075), (.125, -.10), (inner + .006, -.115)]
            else:
                face = [(0, deep + .03), (.034, deep + .03), (.040, deep + .012), (.075, deep + .006), (.105, deep + .022), (.135, deep + .016), (inner - .02, deep - .02), (inner + .006, deep - .03)]
            m = lathe(face + [(r, x - .008) for r, x in face[::-1]], fine)
            if near:
                holes = M.batch_boolean([M.cylinder(.2, .011, .011, 14).rotate((0, 90, 0)).translate((-.2, np.cos(t) * .148, np.sin(t) * .148)) for t in np.arange(10) * np.pi / 5], mf.OpType.Add)
                m = m - holes
                m = M.batch_boolean([m] + [M.cylinder(.016, .010, .010, 6).rotate((0, 90, 0)).translate((face[3][1] - .004, np.cos(t) * .072, np.sin(t) * .072)) for t in np.arange(6 if not s.get("truck") else 10) * 2 * np.pi / (6 if not s.get("truck") else 10)], mf.OpType.Add)
            parts.append((m, s["tint"]))
        # what is behind: the disc and its caliper, and the dark
        if near:
            parts.append((lathe([(.05, -.095), (rr * .80, -.095), (rr * .80, -.115), (.05, -.115)], 24), "disc"))
            c = lathe([(rr * .55, -.078), (rr * .86, -.078), (rr * .86, -.13), (rr * .55, -.13)], 24) ^ box(.4, .14, .5, at=(0, 0, .25)).rotate((20, 0, 0))
            parts.append((c, "steel"))
        parts.append((lathe([(0, -.14), (rr - .02, -.14), (rr - .02, -.15), (0, -.15)], 18), "under"))
        P, N, K = [], [], []
        for m, mat in parts:
            q = m.to_mesh(); v = np.asarray(q.vert_properties, float)[:, :3]; p = v[np.asarray(q.tri_verts)]
            e = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); a = np.linalg.norm(e, axis=1); ok = a > 1e-11
            if not near and mat != "rubber":  # from where this one is seen, its back never shows
                ok &= e[:, 0] > -.2 * a
            p, e, a = p[ok], e[ok], a[ok]
            # nobody sees the back of a wheel but from under the car
            n = V.creased(p, e / a[:, None], a, limit=.75)
            P.append(p); N.append(n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)); K.append(np.full(len(p), V.ID[mat]))
        p, n, k = np.concatenate(P), np.concatenate(N), np.concatenate(K)
        o = V.near_order(p, k, [])
        p, n, k = p[o], n[o], k[o]
        ao = V.occlusion(p.reshape(-1, 3), n.reshape(-1, 3), p, 48)
        levels.append((lod, False, V.weld(p, n, k, ao)))
    return dict(wheel=True, radius=R, width=w), levels
