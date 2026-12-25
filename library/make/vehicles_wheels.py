"""Wheels: a tyre with a flat tread, a shoulder and a sidewall, a barrel, a face with real spokes, a brake disc behind them.

Made at a radius of one unit of tyre, 0.33 m, axle along x with the outside at x = 0 and the wheel standing inward from it. The page
scales them to each car. One wheel is one mesh, and a car has four of it. The blocks of the tread and the rings on the sidewall are
drawn by the page's shader (cars-material.ts), which knows where on the tyre a point lies.
"""
import numpy as np

from vehicles_shape import CS, M, lathe, mf, poly, box

R = 0.33
ADD = mf.OpType.Add
# name: rim: radius as a share of the tyre's; n: how many spokes; pair: half the angle between two that stand together; w0, w1: a spoke's
# width at the hub and at the rim; hub, out: how deep its face lies at either end; fork: it splits in two so far out, by so wide an angle; cut: its
# face is turned bright on the lathe, and the rest of it black
WHEELS = {
    "w_five": dict(rim=.69, n=5, w0=.074, w1=.064, hub=.034, tint="alloy"),
    "w_ten": dict(rim=.68, n=10, w0=.030, w1=.024, hub=.024, tint="alloy"),
    "w_twin": dict(rim=.71, n=5, w0=.030, w1=.027, hub=.032, tint="alloy", pair=.21),
    "w_dark": dict(rim=.72, n=7, w0=.044, w1=.040, hub=.030, tint="gloss", cut=True),
    "w_fork": dict(rim=.73, n=5, w0=.054, w1=.024, hub=.030, tint="gloss", fork=(.42, .245), cut=True),
    "w_vee": dict(rim=.70, n=6, w0=.054, w1=.036, hub=.040, tint="gloss", fork=(.36, .20)),
    "w_aero": dict(rim=.72, n=10, w0=.050, w1=.092, hub=.006, tint="steel", cover=True, cap=.090),
    "w_cover": dict(rim=.63, n=9, w0=.036, w1=.062, hub=.010, tint="alloy", cover=True),
    "w_steel": dict(rim=.62, dish=.055, tint="steel"),
    "w_hub": dict(rim=.575, dish=.045, tint="alloy"),
    "w_wire": dict(rim=.79, n=36, tint="chrome", wire=True),
    "w_truck": dict(rim=.60, dish=-.09, tint="white", truck=True),
}


def tyre(rim, w, seg, near):
    """Its sidewall stands out a little over the rim, with a rib to keep it off kerbs, and breaks into the tread at a shoulder."""
    r0, h = rim * R, R
    mid = r0 + (h - r0) * .5
    if near:
        prof = [(r0 - .004, -.020), (r0 + .003, -.0085), (r0 + .010, -.0050), (r0 + .0135, -.0075), (mid, -.0008), (h - .034, -.0020), (h - .026, -.0052), (h - .0245, -.0088), (h - .012, -.0135), (h - .0035, -.0215), (h - .0002, -.034)]
        for c in (.36, .64):  # grooves round the tread
            x = -w * c
            prof += [(h, x + .0055), (h - .007, x + .004), (h - .007, x - .004), (h, x - .0055)]
        prof += [(h - .0002, -w + .034), (h - .012, -w + .0135)]
    else:
        prof = [(r0 - .004, -.020), (r0 + .010, -.0050), (mid, -.0008), (h - .027, -.0045), (h - .012, -.0135), (h - .0035, -.0215), (h - .0002, -.034), (h - .0002, -w + .034), (h - .012, -w + .0135)]
    return lathe(prof + [(mid, -w + .002), (r0, -w + .015), (r0 - .006, -w + .02)], seg)


def spokes(s, rr, near):
    """Each a bar with a flat face and two bevels, drawn from hub to rim in lengths."""
    inner, hub, cover = rr - .006, s["hub"], s.get("cover")
    deep = .010 if cover else .026
    # from a dished hub the face comes forward to the rim, soon at first
    face = lambda r: -.010 - hub * np.clip(1 - r / inner, 0, 1) ** 1.5
    wide = lambda r: s["w0"] + (s["w1"] - s["w0"]) * r / inner

    def bar(a0, a1, r0, r1, w0, w1, n):
        """From angle a0 at r0 to a1 at r1."""
        rows = []
        for t in np.linspace(0, 1, n + 1):
            r, a, w = r0 + (r1 - r0) * t, a0 + (a1 - a0) * t, (w0 + (w1 - w0) * t) / 2
            c = min(.007, w * .42) if near and not cover else 0
            x = face(r)
            out = [(w, x - deep), (w, x - c), (w - c, x), (-w + c, x), (-w, x - c), (-w, x - deep)] if c else [(w, x - deep), (w, x), (-w, x), (-w, x - deep)]
            rows.append([(q, r * np.cos(a) - v * np.sin(a), r * np.sin(a) + v * np.cos(a)) for v, q in out])
        return [M.hull_points(np.array(p + q)) for p, q in zip(rows, rows[1:])]
    out, n = [], 3 if near else 2
    for i in range(s["n"]):
        a = 2 * np.pi * i / s["n"] + .3
        if "fork" in s:
            at, by = s["fork"]
            out += bar(a, a, .02, inner * at + .004, s["w0"], s["w0"], 1)
            for e in (-1, 1):  # side by side they are as wide as what they part from
                out += bar(a + e * .23 * s["w0"] / (inner * at), a + e * by, inner * at, inner + .004, s["w0"] * .54, s["w1"], n)
        else:
            for e in ((-1, 1) if "pair" in s else (0,)):
                k = e * s.get("pair", 0)
                out += bar(a + k * .85, a + k, .02, inner + .004, s["w0"], s["w1"], n)
    # what they grow out of
    c = s.get("cap", .052)
    out.append(lathe([(0, face(0) - .034), (c, face(c) - .030), (c, face(c) - .004), (c - .006, face(c) + .0008), (0, face(0) + .0008)], 28 if near else 12))
    m = M.batch_boolean(out, ADD)
    x = face(.036)
    if near and not cover:  # the nuts stand in wells round the cap
        ring = [(np.cos(t) * .036, np.sin(t) * .036) for t in 2 * np.pi * np.arange(5) / 5 + .3 + np.pi / 5]
        m = m - M.batch_boolean([M.cylinder(.03, .0095, .0095, 10).rotate((0, 90, 0)).translate((x - .012, y, z)) for y, z in ring], ADD)
        nuts = M.batch_boolean([M.cylinder(.012, .0062, .0062, 6).rotate((0, 90, 0)).translate((x - .013, y, z)) for y, z in ring], ADD)
        return m, [(nuts, "steel")]
    return m, []


def wired(rr, w, near):
    """A motorcycle's: a bright rim, a drum of a hub, spokes laced from its two flanges. Made as wide as a car's; the page draws it in to a third of that."""
    seg, mid = 56 if near else 28, -w / 2
    rim = lathe([(rr + .003, -.010), (rr + .003, -.002), (rr - .006, -.006), (rr - .013, mid + .04), (rr - .013, mid - .04), (rr - .006, -w + .006), (rr + .003, -w + .002), (rr + .003, -w + .010)], seg)
    hub = lathe([(0, .10), (.030, .10), (.030, .05), (.062, .04), (.062, -.02), (.050, -.04), (.050, -w + .04), (.075, -w + .02), (.075, -w - .10), (.030, -w - .12), (0, -w - .12)], 24 if near else 10)
    bars, n = [], 36 if near else 18
    for i in range(n):
        a = 2 * np.pi * i / n; e = 1 if i % 2 else -1; c = a + (.55 if i % 4 < 2 else -.55)  # they cross on the way
        p = np.array([mid + e * .11, .058 * np.cos(a), .058 * np.sin(a)]); q = np.array([mid, (rr - .010) * np.cos(a + (c - a) * .55), (rr - .010) * np.sin(a + (c - a) * .55)])
        t = np.cross(q - p, [1, 0, 0]); t = t / np.linalg.norm(t) * .0019; x = np.array([.005, 0, 0])
        bars.append(M.hull_points(np.array([v + s for v in (p, q) for s in (t, -t, x, -x)])))
    return [(rim, "chrome"), (hub, "alloy"), (M.batch_boolean(bars, ADD), "chrome")]


def wrought(parts, s):
    """All its parts as triangles, their normals and what light reaches them."""
    import vehicles as V
    P, N, K = [], [], []
    for m, mat in parts:
        q = m.to_mesh(); v = np.asarray(q.vert_properties, float)[:, :3]; p = v[np.asarray(q.tri_verts)]
        e = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); a = np.linalg.norm(e, axis=1); ok = a > 1e-11
        if mat not in ("rubber", "under"):  # nobody sees the back of a wheel but from under the car
            ok &= (e[:, 0] > -.2 * a) | bool(s.get("wire"))
        p, e, a = p[ok], e[ok], a[ok]
        n = V.creased(p, e / a[:, None], a, limit=.80)
        k = np.full(len(p), V.ID[mat])
        if s.get("cut") and mat == "gloss":
            k[e[:, 0] > .93 * a] = V.ID["alloy"]
        P.append(p); N.append(n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)); K.append(k)
    p, n, k = np.concatenate(P), np.concatenate(N), np.concatenate(K)
    o = V.near_order(p, k, [])
    p, n, k = p[o], n[o], k[o]
    ao = V.occlusion(p.reshape(-1, 3), n.reshape(-1, 3), p, 48)
    return p, n, k, ao


def make(name):
    import vehicles as V
    s = WHEELS[name]; w = .215 * s.get("wide", 1); levels = []
    for lod in (2, 1):
        near = lod == 2; seg = 56 if near else 32; fine = 40 if near else 24; rr = s["rim"] * R
        parts = [(tyre(s["rim"], w, seg, near), "rubber")]
        tint = s["tint"]
        if s.get("wire"):
            levels.append((lod, False, V.weld(*wrought(parts + wired(rr, w, near), s))))
            continue
        # the flange is bright and the barrel behind it, full of brake dust, is not
        flange = [(rr + .003, -.008), (rr + .003, -.004), (rr - .003, -.002), (rr - .009, -.0045), (rr - .012, -.016), (rr - .006, -.018)] if near else [(rr + .003, -.008), (rr - .001, -.002), (rr - .011, -.010), (rr - .006, -.018)]
        parts.append((lathe(flange, seg), "alloy" if s.get("cut") or name == "w_aero" else tint))
        barrel = [(rr - .011, -.014), (rr - .017, -.05), (rr - .030, -.085), (rr - .024, -w + .02), (rr - .004, -w + .015), (rr - .004, -.014)]
        parts.append((lathe(barrel if near else [barrel[i] for i in (0, 2, 3, 4, 5)], fine), "steel" if tint != "white" else tint))
        if s.get("n"):
            m, more = spokes(s, rr, near)
            parts += [(m, tint), *more]
            if near or s.get("cover"):  # a cap over the axle's end
                x = -.010 - s["hub"] + .0008
                k = .056 if name == "w_aero" else .0235
                parts.append((lathe([(0, x - .01), (k, x - .01), (k, x + .003), (k - .004, x + .0055), (0, x + .0055)], 24 if near else 10), "alloy" if tint in ("gloss", "steel") else "steel"))
        else:
            d, inner = s["dish"], rr - .010
            deep = -.03 - max(d, .02)
            if s.get("truck"):  # hub and nuts stand out, or lie deep in the hind ones
                face = [(0, -.03), (.05, -.03), (.052, -.06), (.085, -.075), (.115, -.075), (.125, -.10), (inner + .006, -.115)]
            else:
                face = [(0, deep + .03), (.034, deep + .03), (.040, deep + .012), (.075, deep + .006), (.105, deep + .022), (.135, deep + .016), (inner - .02, deep - .02), (inner + .006, deep - .03)]
            m = lathe(face + [(r, x - .008) for r, x in face[::-1]], 36 if near else 16)
            if near:
                holes = M.batch_boolean([M.cylinder(.2, .011, .011, 14).rotate((0, 90, 0)).translate((-.2, np.cos(t) * .148, np.sin(t) * .148)) for t in np.arange(10) * np.pi / 5], ADD)
                m = m - holes
                k = 10 if s.get("truck") else 6
                m = M.batch_boolean([m] + [M.cylinder(.016, .010, .010, 6).rotate((0, 90, 0)).translate((face[3][1] - .004, np.cos(t) * .072, np.sin(t) * .072)) for t in np.arange(k) * 2 * np.pi / k], ADD)
            parts.append((m, tint))
        # what is behind: the disc and its caliper, and the dark
        if near:
            parts.append((lathe([(.05, -.080), (rr * .84, -.080), (rr * .84, -.100), (.05, -.100)], 32), "disc"))
            c = lathe([(rr * .55, -.062), (rr * .88, -.062), (rr * .88, -.115), (rr * .55, -.115)], 24) ^ box(.4, .14, .5, at=(0, 0, .25)).rotate((20, 0, 0))
            parts.append((c, "steel"))
        parts.append((lathe([(0, -.14), (rr - .02, -.14), (rr - .02, -.15), (0, -.15)], 18), "under"))
        levels.append((lod, False, V.weld(*wrought(parts, s))))
    return dict(wheel=True, radius=R, width=w), levels
