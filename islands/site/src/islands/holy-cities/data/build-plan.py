#!/usr/bin/env python3
"""The Holy Cities island's plan, from OpenStreetMap, in the island's frame.

Reads the cached Overpass answer (pipeline/terrain_cache/source/holy-cities-vatican-osm.json, not committed: fetch
it again by posting query.overpassql, beside this script, to https://overpass-api.de/api/interpreter)
and writes plan.json beside this script: every mapped thing inside the slab, as outlines and points in metres, x east
and z south of the obelisk's axis (site/src/islands/holy-cities/frame.ts). Nothing is fitted or corrected here: this
is the map as mapped, © OpenStreetMap contributors, ODbL. What the model sets out again from Bernini's geometry and
the measured plates is said where it is done.

    python3 site/src/islands/holy-cities/data/build-plan.py [--svg out.svg]
"""
import json, math, sys, collections
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
RAW = ROOT / "pipeline/terrain_cache/source/holy-cities-vatican-osm.json"
ORIGIN = (41.9022401, 12.4572610)          # frame.ts ORIGIN
AXIS_BEARING = 88.34                       # frame.ts AXIS_BEARING
# The slab, in site coordinates (metres along the axis from the obelisk, east positive; metres south of it):
# from behind the apse to the mouth of the square on Piazza Pio XII, and a margin outside each arm of the colonnade.
SLAB = dict(a0=-455.0, a1=150.0, s0=-170.0, s1=170.0)

RAD = math.pi / 180
A, E2 = 6378137.0, 0.00669437999014
_s = math.sin(ORIGIN[0] * RAD)
M_LAT = (A * (1 - E2)) / (1 - E2 * _s * _s) ** 1.5 * RAD
M_LON = A / math.sqrt(1 - E2 * _s * _s) * math.cos(ORIGIN[0] * RAD) * RAD
AX, AZ = math.sin(AXIS_BEARING * RAD), -math.cos(AXIS_BEARING * RAD)

def xz(p):
    return ((p["lon"] - ORIGIN[1]) * M_LON, -(p["lat"] - ORIGIN[0]) * M_LAT)

def to_site(x, z):
    return (x * AX + z * AZ, -x * AZ + z * AX)

def in_slab(x, z, pad=0.0):
    a, s = to_site(x, z)
    return SLAB["a0"] - pad <= a <= SLAB["a1"] + pad and SLAB["s0"] - pad <= s <= SLAB["s1"] + pad

def ring(geom):
    pts = [xz(p) for p in geom]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts

def flat(pts):
    return [round(v, 2) for p in pts for v in p]

def centroid(pts):
    a2 = cx = cz = 0.0
    n = len(pts)
    for i in range(n):
        x1, z1 = pts[i]; x2, z2 = pts[(i + 1) % n]
        c = x1 * z2 - x2 * z1
        a2 += c; cx += (x1 + x2) * c; cz += (z1 + z2) * c
    if abs(a2) < 1e-9:
        return (sum(p[0] for p in pts) / n, sum(p[1] for p in pts) / n, 0.0)
    return (cx / (3 * a2), cz / (3 * a2), abs(a2) / 2)

def num(v):
    if v is None:
        return None
    try:
        return float(str(v).replace(",", ".").split()[0])
    except ValueError:
        return None

KEEP = ("name", "building", "building:part", "height", "min_height", "roof:shape", "roof:height", "building:levels",
        "amenity", "man_made", "historic", "highway", "surface", "barrier", "natural", "artwork_type", "tourism",
        "landuse", "leisure", "lamp_type", "lamp_mount", "material", "inscription", "subject", "wikidata", "ele",
        "step_count", "incline", "leaf_type", "genus", "species")

def tags(e):
    t = e.get("tags") or {}
    return {k: t[k] for k in KEEP if k in t}

def main():
    data = json.loads(RAW.read_text())
    out = collections.OrderedDict()
    out["what"] = ("St Peter's and its square as OpenStreetMap maps them, in the Holy Cities island's frame: metres, "
                   "x east and z south of the obelisk's axis. Outlines are x,z pairs. As mapped, nothing fitted.")
    out["source"] = dict(licence="© OpenStreetMap contributors, ODbL 1.0", via="Overpass API",
                         osm_base=data["osm3s"]["timestamp_osm_base"], query="site/src/islands/holy-cities/data/query.overpassql")
    out["frame"] = dict(origin=dict(lat=ORIGIN[0], lon=ORIGIN[1]), axis_bearing=AXIS_BEARING, slab_site=SLAB)
    cols, parts, buildings, areas, lines, points, fountains = [], [], [], [], [], collections.defaultdict(list), []
    for e in data["elements"]:
        t = e.get("tags") or {}
        if e["type"] == "node":
            x, z = xz(e)
            if not in_slab(x, z, 5):
                continue
            kind = None
            if t.get("artwork_type") == "statue" or (t.get("historic") == "memorial" and t.get("memorial") == "statue"): kind = "statue"
            elif t.get("barrier") == "bollard": kind = "bollard"
            elif t.get("highway") == "street_lamp": kind = "lamp"
            elif t.get("natural") == "tree": kind = "tree"
            elif t.get("amenity") == "drinking_water": kind = "drinking_water"
            elif t.get("historic") == "memorial": kind = "memorial"
            elif t.get("barrier") == "block": kind = "block"
            if kind:
                rec = [round(x, 2), round(z, 2)]
                extra = {k: v for k, v in tags(e).items() if k in ("name", "lamp_type", "lamp_mount", "height", "subject", "inscription", "material", "genus", "species", "leaf_type")}
                points[kind].append(rec + ([extra] if extra else []))
            continue
        members = []
        if e["type"] == "way":
            if "geometry" not in e: continue
            members = [("outer", e["geometry"])]
        else:
            for m in e.get("members", []):
                if m["type"] == "way" and "geometry" in m:
                    members.append((m.get("role") or "outer", m["geometry"]))
        if not members:
            continue
        allpts = [xz(p) for _, g in members for p in g]
        if not any(in_slab(x, z, 0) for x, z in allpts):
            continue
        tg = tags(e)
        rec = dict(id=f"{e['type']}/{e['id']}", **({"tags": tg} if tg else {}))
        closed = all(g[0] == g[-1] for _, g in members)
        if t.get("building:part") == "column" and e["type"] == "way":
            pts = ring(e["geometry"]); cx, cz, _ = centroid(pts)
            r = sum(math.hypot(p[0] - cx, p[1] - cz) for p in pts) / len(pts)
            cols.append([round(cx, 2), round(cz, 2), round(r, 2), num(t.get("height")), num(t.get("min_height")) or 0])
            continue
        rec["rings"] = [dict(role=role, p=flat(ring(g))) for role, g in members]
        if t.get("amenity") == "fountain":
            fountains.append(rec)
        elif "building:part" in t:
            rec["height"], rec["min_height"] = num(t.get("height")), num(t.get("min_height")) or 0
            parts.append(rec)
        elif "building" in t:
            rec["height"] = num(t.get("height"))
            buildings.append(rec)
        elif closed and (t.get("highway") == "pedestrian" or t.get("man_made") in ("artwork", "courtyard") or t.get("landuse") or t.get("leisure") or t.get("natural") in ("water", "wood", "scrub") or t.get("area") == "yes"):
            areas.append(rec)
        elif t.get("highway") or t.get("barrier") or t.get("man_made") or t.get("natural") or t.get("historic"):
            lines.append(rec)
    out["columns"] = dict(what="building:part=column, each as x, z of its centroid, the mapped radius, height, min_height", n=len(cols), p=cols)
    out["parts"] = parts
    out["buildings"] = buildings
    out["fountains"] = fountains
    out["areas"] = areas
    out["lines"] = lines
    out["points"] = points
    (HERE / "plan.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print("plan.json", (HERE / "plan.json").stat().st_size, "bytes;", f"columns {len(cols)}, parts {len(parts)}, buildings {len(buildings)}, fountains {len(fountains)}, areas {len(areas)}, lines {len(lines)};",
          {k: len(v) for k, v in points.items()})
    if "--svg" in sys.argv:
        svg(out, sys.argv[sys.argv.index("--svg") + 1])

def svg(out, path):
    S = 6  # px per metre
    xs = [-470, 165]; zs = [-185, 185]
    W, H = (xs[1] - xs[0]) * S, (zs[1] - zs[0]) * S
    def P(flatpts): return " ".join(f"{(flatpts[i]-xs[0])*S:.1f},{(flatpts[i+1]-zs[0])*S:.1f}" for i in range(0, len(flatpts), 2))
    o = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><rect width="100%" height="100%" fill="#f4f1ea"/>']
    def poly(rec, fill, stroke, sw=1, op=1):
        for r in rec["rings"]:
            o.append(f'<polygon points="{P(r["p"])}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" fill-opacity="{op}"/>')
    for a in out["areas"]:
        t = a.get("tags", {})
        poly(a, "#cfe0c0" if (t.get("landuse") or t.get("leisure")) else ("#e9d9b0" if t.get("man_made") == "artwork" else "#dcd8d0"), "#8a8478", 1, 0.8)
    for b in out["buildings"]: poly(b, "#c9b8a0", "#6d5f4d", 1, 0.7)
    for p in out["parts"]: poly(p, "#e6a57e", "#8f3d1e", 1, 0.45)
    for f in out["fountains"]: poly(f, "#7fb2d6", "#235a82")
    for l in out["lines"]:
        t = l.get("tags", {})
        col = "#b05" if t.get("highway") == "steps" else ("#555" if t.get("barrier") else "#99a")
        for r in l["rings"]: o.append(f'<polyline points="{P(r["p"])}" fill="none" stroke="{col}" stroke-width="1"/>')
    for c in out["columns"]["p"]: o.append(f'<circle cx="{(c[0]-xs[0])*S:.1f}" cy="{(c[1]-zs[0])*S:.1f}" r="{max(c[2],0.75)*S:.1f}" fill="#222"/>')
    colours = dict(statue="#d0281e", bollard="#1e6ad0", lamp="#e0a000", tree="#2e8b3d", memorial="#a0f", drinking_water="#0aa", block="#777")
    for k, pts in out["points"].items():
        for p in pts: o.append(f'<circle cx="{(p[0]-xs[0])*S:.1f}" cy="{(p[1]-zs[0])*S:.1f}" r="{3 if k!="tree" else 6}" fill="{colours.get(k,"#000")}" fill-opacity="0.8"/>')
    o.append("</svg>")
    Path(path).write_text("\n".join(o))
    print("svg", path)

if __name__ == "__main__":
    main()
