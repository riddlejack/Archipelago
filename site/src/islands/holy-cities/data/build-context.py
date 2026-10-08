#!/usr/bin/env python3
"""What stands round St Peter's, for context.ts: the mapped buildings, gardens and trees that touch the slab.

Reads plan.json (beside this script, written by build-plan.py from OpenStreetMap) and writes ../context-map.ts:
every building other than what the model builds itself, each as its outline in site coordinates (metres along the
axis from the obelisk, east positive; metres south of it: frame.ts site()), its courtyards as holes, the cap cut
into triangles, and a height with where the height came from; the grass and garden areas the same way; the trees
as points with a kind and a height. Nothing is clipped here: context.ts cuts everything at the slab's edge.

    pipeline/.venv/bin/python site/src/islands/holy-cities/data/build-context.py

LIDAR (round two). When pipeline/holy_cities_lidar.py has cut the PST LiDAR to the slab (its npz under
pipeline/terrain_cache/source/holy-cities/), every mass the LiDAR covers takes its roof from the survey: the script
writes ../neighbours-roofs.ts, the last-return surface model in the island's y (metres above the paving round the
obelisk) on a 1 m lattice in site coordinates, filled outward from 1.5 m inside each outline so that a wall's top
reads the roof and never the street; context.ts draws walls up to it and the roof as that surface. Each such mass
gets `roof: 'lidar'`, its eave and ridge as read (`eave`, `ridge`, metres above the paving), and `h` from the eave.
Masses the LiDAR does not cover (west of along -376) keep the heights below and a hipped roof.

HEIGHTS (metres from the ground at the building to the top of its walls). Three kinds, named in the output:
  frame    settled in context.ts's scratch renders against Jack's frame DSC_7159 from the dome (FRAME below)
  tag      OpenStreetMap's own height, or building:levels at LEVEL metres a floor plus PLINTH
  assumed  the nearest settled neighbour's, or a figure said in ASSUMED below
"""
import base64, json, math, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
plan = json.loads((HERE / "plan.json").read_text())
AXIS = plan["frame"]["axis_bearing"] * math.pi / 180
AX, AZ = math.sin(AXIS), -math.cos(AXIS)
SLAB = dict(a0=-425.0, a1=125.0, s0=-128.0, s1=128.0)   # frame.ts SLAB
LEVEL, PLINTH = 4.0, 1.0                                 # ESTIMATED: a Roman palazzo's floor, and its plinth

# What the model builds itself (basilica, the two corridors, the obelisk and its base): left out.
BUILT = {"way/244159210", "way/246418139", "way/255907697", "way/23952126", "way/799694267"}
# Heights read off Jack's frame DSC_7159 through the fitted camera (context.ts header says how).
FRAME = {
    "relation/49690": 27.0,      # the Apostolic Palace: the parapet of the range beside the Braccio di Costantino
    "relation/2692470": 23.0,    # the palace at the north of the square's mouth (Propilei nord): its eave
    "relation/1590809": 23.0,    # the palace at the south of the mouth (Propilei sud): its eave
    "way/113968312": 19.0,       # the blocks behind the south arm: within about 2 m, not moved further
    "way/113968314": 16.0,
    "way/1417734121": 16.0,
    "way/113800553": 17.0,       # Santi Michele e Magno
}
# Not in his frame and not tagged: the nearest settled neighbour's, unless a note says otherwise.
ASSUMED = {
    "way/215289671": 35.0,       # the Sistine Chapel: stands a storey above the palace round it (20.7 m inside, Wikipedia)
    "way/215302734": 27.0,       # Cappella Paolina: the palace's
    "relation/173060": 25.0,     # the museums' south end (the map: five levels), a little under the palace
    "way/215135820": 9.0,        # the low range behind the north arm (hidden by the arm in his frame)
    "relation/12043626": 11.0,   # the Passetto di Borgo (hidden by the trees in his frame)
    "way/426549364": 14.0,       # the range under the north transept
    "way/44529511": 18.0,
    "way/44522478": 27.0,        # the sacristy (Marchionni): its body, not its dome
    "way/149958436": 14.0,       # the bridge from the basilica to the sacristy
    "way/23952183": 20.0,        # the audience hall (the slab keeps a sliver of it)
    "way/149715290": 16.0, "way/149715291": 16.0, "way/149714726": 16.0,   # the Teutonic college and its church
    "relation/22290": 24.0,      # the Sant'Uffizio, as the palaces at the mouth
    "relation/19396935": 19.0, "way/661986023": 18.0, "way/111699354": 12.0, "way/215135818": 12.0,
    "way/44527959": 18.0, "way/130743575": 12.0, "way/1172173326": 19.0,
    "way/113800651": 14.0, "way/113800670": 12.0, "relation/13399078": 11.0,
}
DEFAULT = 14.0
# A building of which the slab keeps a strip thinner than this is left out: a wall-thin fin on the slab's edge is no mass.
SLIVER = 3.5
FLAT = {"way/23952183", "way/535197902", "way/111699749", "way/111699753", "way/662078641"}


def to_site(x, z):
    return (x * AX + z * AZ, -x * AZ + z * AX)

def pts(flat):
    return [to_site(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]

def area(p):
    return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2

def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

def near(a, b, e=0.02):
    return abs(a[0] - b[0]) < e and abs(a[1] - b[1]) < e

def loops(rings):
    """Member ways joined end to end into closed rings (build-plan.py has already dropped a closed way's repeat)."""
    segs, out = [list(r) for r in rings if len(r) > 1], []
    while segs:
        cur = segs.pop(0)
        while True:
            if len(cur) > 3 and near(cur[0], cur[-1]):
                cur.pop(); break
            for k, sg in enumerate(segs):
                if near(sg[0], cur[-1]): cur += sg[1:]; segs.pop(k); break
                if near(sg[-1], cur[-1]): cur += sg[::-1][1:]; segs.pop(k); break
            else:
                break
        if len(cur) > 2: out.append(cur)
    return out

def simplify(p, close=0.3, dev=0.12):
    """Drops points that repeat the last, and points on a straight run."""
    q = []
    for v in p:
        if not q or math.hypot(v[0] - q[-1][0], v[1] - q[-1][1]) > close: q.append(v)
    if len(q) > 1 and math.hypot(q[0][0] - q[-1][0], q[0][1] - q[-1][1]) <= close: q.pop()
    changed = True
    while changed and len(q) > 3:
        changed = False
        for i in range(len(q)):
            a, b, c = q[i - 1], q[i], q[(i + 1) % len(q)]
            l = math.hypot(c[0] - a[0], c[1] - a[1])
            if l > 1e-6 and abs(cross(a, c, b)) / l < dev and (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0:
                q.pop(i); changed = True; break
    return q

def inside(p, poly):
    c = False
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < a[0] + (p[1] - a[1]) * (b[0] - a[0]) / (b[1] - a[1]): c = not c
    return c

def crosses(p1, p2, p3, p4):
    return cross(p3, p4, p1) * cross(p3, p4, p2) < 0 and cross(p1, p2, p3) * cross(p1, p2, p4) < 0

def polygons(rec):
    """A record's rings as [(outer, [holes])]: outers counter-clockwise in (along, south), holes the other way."""
    outers = [simplify(l) for l in loops([pts(r["p"]) for r in rec["rings"] if r["role"] != "inner"])]
    inners = [simplify(l) for l in loops([pts(r["p"]) for r in rec["rings"] if r["role"] == "inner"])]
    outers = [o if area(o) > 0 else o[::-1] for o in outers if len(o) > 2 and abs(area(o)) > 1]
    out = [(o, []) for o in outers]
    for h in inners:
        if len(h) < 3 or abs(area(h)) < 1: continue
        if area(h) > 0: h = h[::-1]
        for o, hs in out:
            if inside(h[0], o): hs.append(h); break
    return out

def triangulate(outer, holes):
    """Ear clipping, the holes bridged into the outline first. Returns the points and index triples."""
    P = list(outer) + [v for h in holes for v in h]
    ring = list(range(len(outer)))
    hole_ix, n0 = [], len(outer)
    for h in holes:
        hole_ix.append(list(range(n0, n0 + len(h)))); n0 += len(h)
    edges = lambda: [(ring[i], ring[(i + 1) % len(ring)]) for i in range(len(ring))] + [(h[i], h[(i + 1) % len(h)]) for h in hole_ix for i in range(len(h))]
    todo = sorted(hole_ix, key=lambda h: -max(P[i][0] for i in h))
    for h in todo:
        E = edges()
        cands = sorted(((math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]), k, j) for k, i in enumerate(ring) for j in h), key=lambda c: c[0])
        for _, k, j in cands:
            a, b = P[ring[k]], P[j]
            if any(crosses(a, b, P[e0], P[e1]) for e0, e1 in E): continue
            m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            if not inside(m, outer) or any(inside(m, hh) for hh in holes): continue
            jj = h.index(j)
            ring = ring[:k + 1] + h[jj:] + h[:jj + 1] + ring[k:]
            break
        else:
            raise RuntimeError("no bridge")
        hole_ix.remove(h)
    idx, tris, stuck = ring[:], [], 0
    while len(idx) > 3:
        n, done = len(idx), False
        for k in range(n):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % n]
            a, b, c = P[i0], P[i1], P[i2]
            if cross(a, b, c) <= 1e-7: continue
            ok = True
            for m in idx:
                if m in (i0, i1, i2): continue
                p = P[m]
                if near(p, a, 1e-9) or near(p, b, 1e-9) or near(p, c, 1e-9): continue
                if cross(a, b, p) >= -1e-9 and cross(b, c, p) >= -1e-9 and cross(c, a, p) >= -1e-9: ok = False; break
            if ok:
                tris.append((i0, i1, i2)); idx.pop(k); done = True; break
        if not done:
            # a flat corner (three points in a line) is no ear: drop it and go on
            for k in range(n):
                if abs(cross(P[idx[k - 1]], P[idx[k]], P[idx[(k + 1) % n]])) <= 1e-7:
                    idx.pop(k); done = True; break
            if not done:
                stuck += 1; idx.pop(0)
    if len(idx) == 3 and abs(cross(P[idx[0]], P[idx[1]], P[idx[2]])) > 1e-7: tris.append(tuple(idx))
    return P, tris, stuck

def touches(poly):
    """Whether any of the outline lies inside the slab (a corner inside, or an edge across it)."""
    if any(SLAB["a0"] < a < SLAB["a1"] and SLAB["s0"] < s < SLAB["s1"] for a, s in poly): return True
    box = [(SLAB["a0"], SLAB["s0"]), (SLAB["a1"], SLAB["s0"]), (SLAB["a1"], SLAB["s1"]), (SLAB["a0"], SLAB["s1"])]
    if any(inside(c, poly) for c in box): return True
    return any(crosses(poly[i], poly[(i + 1) % len(poly)], box[j], box[(j + 1) % 4]) for i in range(len(poly)) for j in range(4))

def depth_in_slab(poly):
    """The smaller side of the box round the part of an outline inside the slab, metres (0 when none is)."""
    q = list(poly)
    for ax, v, less in ((0, SLAB["a0"], False), (0, SLAB["a1"], True), (1, SLAB["s0"], False), (1, SLAB["s1"], True)):
        out = []
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            ain, bin_ = (a[ax] <= v) == less or a[ax] == v, (b[ax] <= v) == less or b[ax] == v
            if ain: out.append(a)
            if ain != bin_:
                t = (v - a[ax]) / (b[ax] - a[ax]); out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        q = out
        if len(q) < 3: return 0.0
    return min(max(c[0] for c in q) - min(c[0] for c in q), max(c[1] for c in q) - min(c[1] for c in q))

def num(v):
    try: return float(str(v).replace(",", ".").split()[0])
    except (ValueError, IndexError, TypeError): return None

def shape(outer, holes):
    P, tris, stuck = triangulate(outer, holes)
    got = sum(abs(cross(P[a], P[b], P[c])) / 2 for a, b, c in tris)
    want = area(outer) + sum(area(h) for h in holes)
    rings, n0 = [list(range(len(outer)))], len(outer)
    for h in holes:
        rings.append(list(range(n0, n0 + len(h)))); n0 += len(h)
    return dict(v=[round(c, 2) for p in P for c in p], rings=rings, t=[i for t in tris for i in t]), got, want, stuck

# --- the LiDAR (round two) ----------------------------------------------------------------------------------------------
NPZ = HERE.parents[4] / "pipeline" / "terrain_cache" / "source" / "holy-cities" / "lidar-site.npz"
# What kind of front each mass gets in context.ts: the palace's orders (Letarouilly), a Roman palazzo's window rhythm, or
# none (churches and chapels keep their own fronts unmodelled; low ranges, the hall and the Passetto stay plain).
PALACE = {"relation/49690", "way/44529511", "way/426549364", "relation/173060"}
PLAIN = {"way/23952183", "relation/12043626", "way/111699354", "way/535197902", "way/149958436", "way/215135818", "relation/13399078"}
INSIDE_RING = 1.5      # metres inside an outline from which the roof is read (the LiDAR's edge cells mix roof and street)

def kind_of(m):
    n = m["name"].lower()
    if m["id"].split("#")[0] in PALACE: return "palace"
    if m["id"].split("#")[0] in PLAIN: return "plain"
    if "chiesa" in n or "cappella" in n or "sistina" in n: return "church"
    return "palazzo"

def lidar(masses):
    """Reads each mass's eave and ridge off the LiDAR, marks which are drawn from it, and writes neighbours-roofs.ts."""
    import numpy as np, cv2
    from scipy.ndimage import distance_transform_edt, median_filter
    L = np.load(NPZ)
    a, s, datum = L["a"], L["s"], float(L["datum"])
    surf = np.fmin(L["dsm"], L["last"]) - datum           # the last return where a tree hangs over a roof or a court
    ground = L["dtm"] - datum
    ok = np.isfinite(surf)
    filled = np.where(ok, surf, 0)
    surf = np.where(ok, median_filter(filled, size=3), np.nan)
    H, W = surf.shape
    px = lambda poly: np.array([[(pa - a[0]) * 1.0, (ps - s[0]) * 1.0] for pa, ps in poly], np.float64)
    claim = np.zeros((H, W), np.int32) - 1               # which mass's outline a cell lies in (the smallest wins)
    deep = np.zeros((H, W), np.float32)                   # how far inside its outline a cell lies
    order = sorted(range(len(masses)), key=lambda k: -abs(area(list(zip(masses[k]["v"][0::2], masses[k]["v"][1::2])))))
    rows = []
    for k in order:
        m = masses[k]
        V = list(zip(m["v"][0::2], m["v"][1::2]))
        mask = np.zeros((H, W), np.uint8)
        rings = [px([V[i] for i in r]) for r in m["rings"]]
        cv2.fillPoly(mask, [np.round(r * 16).astype(np.int32) for r in rings], 1, lineType=cv2.LINE_8, shift=4)
        inn = mask.astype(bool)
        if not inn.any(): continue
        d = distance_transform_edt(inn)
        cover = ok[inn].mean()
        m["kind"] = kind_of(m)
        if cover < 0.9:
            m["roof"] = "flat" if m["flat"] else "hip"; continue
        claim[inn] = k
        deep[inn] = d[inn]
        rim = inn & (d >= INSIDE_RING) & (d < INSIDE_RING + 2)
        core = inn & (d >= INSIDE_RING)
        g = float(np.nanmedian(ground[inn]))
        eave = float(np.nanpercentile(surf[rim], 25)) if rim.any() else float(np.nanmedian(surf[inn]))
        ridge = float(np.nanpercentile(surf[core], 98)) if core.any() else eave
        m.update(roof="lidar", src="lidar", eave=round(eave, 2), ridge=round(ridge, 2), h=round(eave - g, 1))
        rows.append((m["id"], m["name"], eave, ridge, g))
    # the roof surface: read from 1.5 m inside the outlines, filled outward to 2.5 m beyond them
    valid = (claim >= 0) & (deep >= INSIDE_RING) & np.isfinite(surf)
    _, (ii, jj) = distance_transform_edt(~valid, return_indices=True)
    near = distance_transform_edt(claim < 0) <= 2.5
    roof = np.where(near, surf[ii, jj], np.nan)
    # crop to the slab
    j0, j1 = int(SLAB["a0"] - a[0]), int(SLAB["a1"] - a[0]) + 1
    i0, i1 = int(SLAB["s0"] - s[0]), int(SLAB["s1"] - s[0]) + 1
    roof = roof[i0:i1, j0:j1]
    q = np.where(np.isfinite(roof), np.clip(np.round((roof + 10) * 20), 1, 65535), 0).astype("<u2")
    b64 = base64.b64encode(q.tobytes()).decode()
    out = ["// The neighbours' roofs from the PST LiDAR (MASE, Lazio, 1 m, flown 2 May 2008; CC BY 4.0): the last-return surface",
           "// in the island's y (metres above the paving round the obelisk), on a 1 m lattice in site coordinates over the slab,",
           "// read from 1.5 m inside each outline and filled outward 2.5 m beyond it, so a wall's top reads the roof and not the",
           "// street. WRITTEN BY data/build-context.py from pipeline/holy_cities_lidar.py's cut: change those, not this.",
           "// Samples are uint16 little-endian, row by row from south s0 (north first), each (y + 10) * 20; 0 where none.",
           "",
           f"export const ROOF_GRID = {{ a0: {SLAB['a0']}, s0: {SLAB['s0']}, step: 1, w: {q.shape[1]}, h: {q.shape[0]}, datum: {datum:.2f} }} as const;",
           f"export const ROOF_SAMPLES = '{b64}';", ""]
    (HERE.parent / "neighbours-roofs.ts").write_text("\n".join(out))
    print(f"neighbours-roofs.ts: {q.shape[1]} x {q.shape[0]}, {int((q > 0).sum())} samples, {len(b64) // 1024} KB; datum {datum:.2f} m")
    for r in rows: print(f"  LIDAR {r[0]:22s} eave {r[2]:6.2f}  ridge {r[3]:6.2f}  ground {r[4]:6.2f}  {r[1][:40]}")
    # the masses inside another's outline (the Sistine and the Paoline in the palace's): carved from the bigger's roof
    for k, m in enumerate(masses):
        m.setdefault("kind", kind_of(m)); m.setdefault("roof", "flat" if m["flat"] else "hip")
        V = list(zip(m["v"][0::2], m["v"][1::2]))
        cx, cs = sum(p[0] for p in V) / len(V), sum(p[1] for p in V) / len(V)
        carve = []
        for o, n in enumerate(masses):
            if o == k or n is m: continue
            W2 = list(zip(n["v"][0::2], n["v"][1::2]))
            outer = [W2[i] for i in n["rings"][0]]
            if abs(area(outer)) < abs(area([V[i] for i in m["rings"][0]])): continue
            if inside((cx, cs), outer): masses[o].setdefault("_carve", []).append(m["id"])
    for m in masses: m["carve"] = m.pop("_carve", [])

def main():
    masses, left_out, notes, slivers = [], [], [], []
    for b in plan["buildings"]:
        t = b.get("tags", {})
        if b["id"] in BUILT: continue
        for k, (outer, holes) in enumerate(polygons(b)):
            if not touches(outer): continue
            small = area(outer) < 30 and (num(t.get("height")) or 0) < 5
            if small or t.get("building") in ("roof", "kiosk", "gazebo", "guardhouse") or t.get("amenity") in ("shelter", "security_booth", "police"):
                left_out.append(b["id"]); continue
            deep = depth_in_slab(outer)
            if deep < SLIVER:
                slivers.append(f"{b['id']} ({deep:.1f} m)"); continue
            if b["id"] in FRAME: h, src = FRAME[b["id"]], "frame"
            elif num(t.get("height")) and b["id"] not in ASSUMED: h, src = num(t["height"]), "tag"
            elif num(t.get("building:levels")) and b["id"] not in ASSUMED: h, src = num(t["building:levels"]) * LEVEL + PLINTH, "tag"
            elif b["id"] in ASSUMED: h, src = ASSUMED[b["id"]], "assumed"
            else: h, src = DEFAULT, "assumed"
            s, got, want, stuck = shape(outer, holes)
            if stuck or abs(got - want) > 0.01 * want + 0.5: notes.append(f"{b['id']}: cap {got:.0f} of {want:.0f} m2, stuck {stuck}")
            masses.append(dict(id=b["id"] + (f"#{k}" if k else ""), name=t.get("name", ""), h=h, src=src, flat=b["id"] in FLAT, **s))
    gardens, planted = [], []
    for a in plan["areas"]:
        t = a.get("tags", {})
        if not (t.get("leisure") in ("park", "garden") or t.get("landuse") in ("grass", "cemetery")): continue
        for outer, holes in polygons(a):
            if not touches(outer): continue
            s, got, want, stuck = shape(outer, holes)
            if stuck or abs(got - want) > 0.01 * want + 0.5: notes.append(f"{a['id']}: cap {got:.0f} of {want:.0f} m2, stuck {stuck}")
            gardens.append(dict(id=a["id"], v=s["v"], t=s["t"]))
            planted.append(outer)
    # The trees: a kind and a height by a stated rule (context.ts header), from the map's leaf_type and a hash of
    # the mapped position, so the same tree is the same every build.
    solids = [pts(r["p"]) for b in plan["buildings"] for r in b["rings"] if r["role"] != "inner" and len(r["p"]) > 5 and b["id"] not in ("relation/1590809", "relation/2692470", "relation/12043626", "relation/13399078", "relation/19396935", "relation/5252047")]
    solids += [m_outer for m_outer in (loops([pts(r["p"]) for r in b["rings"] if r["role"] != "inner"]) [0] for b in plan["buildings"] if b["id"] in ("relation/1590809", "relation/2692470", "relation/12043626"))]
    trees, in_building = [], 0
    for p in plan["points"]["tree"]:
        a, s = to_site(p[0], p[1])
        if not (SLAB["a0"] + 6 < a < SLAB["a1"] - 6 and SLAB["s0"] + 6 < s < SLAB["s1"] - 6): continue
        if any(inside((a, s), poly) for poly in solids): in_building += 1; continue
        leaf = (p[2] if len(p) > 2 else {}).get("leaf_type")
        hsh = (math.sin(p[0] * 12.9898 + p[1] * 78.233) * 43758.5453) % 1
        if leaf == "needleleaved": kind, h = 1, 16.0
        elif leaf == "palm": kind, h = 0, 8.0
        elif hsh < 0.3 and any(inside((a, s), g) for g in planted): kind, h = 1, 14.0 + 2 * hsh / 0.3   # 14 to 16 m
        else: kind, h = 0, 8.0 + 4 * hsh                      # 8 to 12 m
        trees += [round(a, 2), round(s, 2), kind, round(h, 1)]

    if NPZ.exists(): lidar(masses)
    else:
        for m in masses: m.update(kind=kind_of(m), roof="flat" if m["flat"] else "hip", carve=[])
    j = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False)
    out = ["// What stands round St Peter's as OpenStreetMap maps it: the buildings, gardens and trees that touch the slab, copied",
           "// from data/plan.json ((c) OpenStreetMap contributors, ODbL 1.0) in site coordinates (frame.ts site(): metres along the",
           "// axis from the obelisk, east positive; metres south of it). Outlines as mapped (points on a straight run dropped),",
           "// not yet cut at the slab's edge. WRITTEN BY data/build-context.py: change that, not this. Heights and where each is",
           "// from: that script's FRAME, ASSUMED and the map's tags; context.ts's header says what they rest on.",
           "",
           "export interface MapMass {",
           "  id: string;",
           "  name: string;",
           "  /** metres from the ground to the top of the walls */",
           "  h: number;",
           "  src: 'lidar' | 'frame' | 'tag' | 'assumed';",
           "  flat: boolean;",
           "  /** the roof: the LiDAR's surface (neighbours-roofs.ts), a hip at ROOF's pitch, or flat */",
           "  roof: 'lidar' | 'hip' | 'flat';",
           "  /** the front context.ts gives it */",
           "  kind: 'palace' | 'palazzo' | 'church' | 'plain';",
           "  /** masses inside this one's outline (ids), left out of its roof */",
           "  carve: readonly string[];",
           "  /** read off the LiDAR: the eave and the ridge, metres above the paving at the obelisk */",
           "  eave?: number;",
           "  ridge?: number;",
           "  /** along, south pairs */",
           "  v: readonly number[];",
           "  /** each ring as indices into v: the outline first (the building on its left, seen with south up), then the courtyards */",
           "  rings: readonly (readonly number[])[];",
           "  /** the cap as index triples into v */",
           "  t: readonly number[];",
           "}",
           "",
           f"/** {len(masses)} buildings. */",
           "export const MAP_MASSES: readonly MapMass[] = ["]
    out += ["  " + j(m) + "," for m in masses]
    out += ["];", "", f"/** {len(gardens)} grass, garden, park and cemetery areas: v as above, t the surface as index triples. */",
            "export const MAP_GARDENS: readonly { id: string; v: readonly number[]; t: readonly number[] }[] = ["]
    out += ["  " + j(g) + "," for g in gardens]
    out += ["];", "", f"/** {len(trees) // 4} trees: along, south, kind (0 a round crown, 1 an umbrella pine), height in metres. */",
            f"export const MAP_TREES: readonly number[] = {j(trees)};", ""]
    (HERE.parent / "context-map.ts").write_text("\n".join(out))
    print(f"context-map.ts: {len(masses)} masses, {len(gardens)} gardens, {len(trees)//4} trees ({in_building} trees inside a mapped building left out); left out {len(left_out)} small or roof-only buildings: {left_out}")
    print("  left out as slivers:", slivers)
    for m in masses: print(f"  {m['id']:22s} {m['h']:5.1f} {m['src']:8s} {m['roof']:5s} {m['kind']:7s} {len(m['v'])//2:3d} pts {len(m['rings'])-1} courts  {m['name']}")
    for n in notes: print("  CHECK", n)

if __name__ == "__main__":
    main()
