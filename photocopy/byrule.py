"""Great buildings raised by rule: churches, mosques, temples, castles, palaces, town halls and lighthouses that nobody has told.

The masons are the viewer's (viewer/src/draft/great), the same that serve rough copies. A finished world holds only the record of each site: its outline, its pieces, its
neighbours, and what the open catalogue Wikidata (CC0) says of its age and manner. The page raises them as it opens (viewer/src/byrule.ts).

Behind a switch, `PHOTOCOPY_GREAT=1`, until the makers of files for Blender, Unity and the like (gltf.py) can raise them too: they would come out without their church.
What somebody has told of, in a place file or a monument of marvels/, is left to that.
"""

from __future__ import annotations

import math
import os

import numpy as np
import shapely

ON = os.environ.get("PHOTOCOPY_GREAT") == "1"
KINDS = {"church": "church", "mosque": "mosque", "temple": "temple", "synagogue": "synagogue", "lighthouse": "lighthouse", "castle": "castle", "palace": "palace"}
CLASSES = {"cathedral": "Q2977 Q56242215 Q56242250 Q56242235 Q56242063 Q58079064", "basilica": "Q163687 Q120560", "church": "Q16970 Q1088552 Q317557 Q56242275", "lighthouse": "Q39715", "mosque": "Q32815 Q1454820 Q1129743",
           "palace": "Q16560 Q53536964", "townhall": "Q25550691 Q543654", "castle": "Q23413 Q751876", "abbey": "Q160742 Q44613", "synagogue": "Q34627", "station": "Q55488 Q18543139", "opera": "Q153562 Q24354",
           "temple": "Q44539 Q5393308 Q842402", "museum": "Q33506 Q207694", "tower": "Q12518 Q200334", "parliament": "Q7138926 Q1802963 Q16831714"}
NEAR = 260  # metres from the photo's spot to which all the small things are made
SKYLINE = 1500  # and to which they are raised at all: beyond, they are houses among the houses


def known(lat: float, lon: float, km: float = SKYLINE / 1000 + 0.1) -> list[dict]:
    """What the open catalogue has within so many kilometres; nothing if it does not answer."""
    from . import net
    kinds = {q: k for k, v in CLASSES.items() for q in v.split()}
    ask = f"""SELECT ?i ?t ?c ?l (GROUP_CONCAT(DISTINCT ?sl;separator="|") AS ?styles) (MIN(?y) AS ?year) (MAX(?h) AS ?height) WHERE {{
      SERVICE wikibase:around {{ ?i wdt:P625 ?c. bd:serviceParam wikibase:center "Point({lon:.4f} {lat:.4f})"^^geo:wktLiteral; wikibase:radius "{km}". }}
      VALUES ?t {{ {" ".join("wd:" + q for q in kinds)} }} ?i wdt:P31 ?t.
      OPTIONAL {{ ?i rdfs:label ?l. FILTER(LANG(?l)="en") }} OPTIONAL {{ ?i wdt:P149 ?s. ?s rdfs:label ?sl. FILTER(LANG(?sl)="en") }}
      OPTIONAL {{ ?i wdt:P571 ?y }} OPTIONAL {{ ?i wdt:P2048 ?h }} }} GROUP BY ?i ?t ?c ?l"""
    try:
        rows = net.get_json("https://query.wikidata.org/sparql", params={"query": ask, "format": "json"}, timeout=40, tries=2)["results"]["bindings"]
    except Exception as e:  # (no catalogue: the map's own words are enough to build by)
        print(f"  the open catalogue does not answer ({type(e).__name__}): great buildings are raised by the map alone", flush=True)
        return []
    out = {}
    for b in rows:
        v = {k: q["value"] for k, q in b.items()}
        if not v.get("c", "").startswith("Point("):
            continue
        x, y = map(float, v["c"][6:-1].split())
        year = v.get("year", "")
        out[v["i"]] = dict(lat=y, lon=x, known={"kind": kinds[v["t"].split("/")[-1]], "name": v.get("l", ""), "styles": [s for s in v.get("styles", "").split("|") if s],
                                                **({"year": int(year[:year.index("-", 1)])} if "-" in year[1:] else {}), **({"height": float(v["height"])} if v.get("height") else {})})
    return list(out.values())


def _ring(poly, cx: float, cy: float) -> list[list[float]]:
    """x to the east and z to the south about the middle; the outer ring turns from +x to +z, its courts the other way."""
    poly = shapely.geometry.polygon.orient(poly, 1)  # (the ground's second number runs south already)
    return [[round(float(v), 2) for x, y in list(r.coords)[:-1] for v in (x - cx, y - cy)] for r in (poly.exterior, *poly.interiors)]


def _piece(p: dict, poly, cx: float, cy: float) -> dict:
    n = lambda k: float(p.get(k) or 0)
    return {k: v for k, v in dict(rings=_ring(poly, cx, cy), low=n("min_height") or n("min_floor") * 3.4, high=n("height") or n("num_floors") * 3.4, rise=n("roof_height"), roof=p.get("roof_shape") or "", colour=p.get("facade_color"),
                                  roofColour=p.get("roof_color"), stuff=p.get("facade_material"), roofStuff=p.get("roof_material")).items() if v is not None}


def take(w, raw: list, said: dict) -> list:
    """Of the outlines to be built, those left to the houses' builders. The great ones go into the world's papers as records (`w.data["great"]`)."""
    if not ON:
        return raw
    great = [i for i, (p, poly, near, _) in enumerate(raw) if (near or math.hypot(poly.centroid.x, poly.centroid.y) < SKYLINE) and p.get("what") in KINDS and not p.get("part") and not p.get("thing") and p.get("id") not in said and p.get("kin") not in said and poly.area > 30]
    if not great:
        return raw
    tree, listed, gone, out = shapely.STRtree([r[1] for r in raw]), known(w.frame.lat, w.frame.lon), set(), []
    spots = [(*map(float, w.frame.xz(q["lat"], q["lon"])), q["known"]) for q in listed]
    for i in great:
        p, poly, _, _ = raw[i]
        if i in gone or poly.geom_type != "Polygon":
            continue
        c, r = poly.centroid, math.sqrt(poly.area)
        mine = [j for j in tree.query(poly) if j != i and raw[j][1].centroid.within(poly) and raw[j][1].area < poly.area]
        told = min((q for q in spots if poly.distance(shapely.Point(q[0], q[1])) < 40), key=lambda q: poly.distance(shapely.Point(q[0], q[1])), default=None)
        round_ = [dict(p=_ring(raw[j][1], c.x, c.y)[0], h=round(float(raw[j][0].get("height") or 8), 1)) for j in tree.query(poly.buffer(40)) if j != i and j not in mine and raw[j][1].geom_type == "Polygon"]
        ways = [dict(p=[round(float(v), 1) for x, y in np.asarray(g.coords)[:, :2] for v in (x - c.x, y - c.y)], w=3 if "pedestrian" in str(f.props.get("class")) else 1 if f.props.get("class") in ("footway", "path", "steps", "cycleway", "track", "service") else 2)
                for f in w.data["near"].get("segment", []) if f.geom.distance(poly) < 60 for g in getattr(f.geom, "geoms", [f.geom]) if g.geom_type == "LineString"]
        lat, lon = map(float, w.frame.latlon(c.x, c.y))
        site = dict(id=str(p["id"]), name=p.get("name") or (told[2]["name"] if told else ""), lat=round(lat, 6), lon=round(lon, 6), cc=w.place.get("cc") or "", kind=p.get("class") or KINDS[p["what"]], rings=_ring(poly, c.x, c.y),
                    pieces=[_piece(raw[j][0], raw[j][1], c.x, c.y) for j in mine if raw[j][1].geom_type == "Polygon"], height=float(p.get("height") or 0), floors=float(p.get("num_floors") or 0), roof=p.get("roof_shape") or "", rise=float(p.get("roof_height") or 0),
                    round=round_, ways=ways, **{k: p[n] for k, n in (("colour", "facade_color"), ("roofColour", "roof_color"), ("stuff", "facade_material"), ("roofStuff", "roof_material")) if p.get(n)}, **({"known": told[2]} if told else {}))
        xy = np.asarray(poly.exterior.coords)[:-1]
        y = np.sort(np.asarray(w.height(xy[:, 0], xy[:, 1]), float))
        foot = float(np.quantile(y, 0.6))
        out.append((max(0.0, math.hypot(c.x, c.y) - r), dict(site=site, x=round(c.x, 2), y=round(foot, 2), z=round(c.y, 2), deep=round(min(30.0, max(1.0, foot - float(y[0]) + 1)), 1))))
        gone.update([i, *mine])
    out.sort(key=lambda q: q[0])
    w.data["great"] = [{**g, "fine": 2 if d < NEAR and k < 4 else 1 if d < 2 * NEAR and k < 14 else 0} for k, (d, g) in enumerate(out)]
    if out:
        w.note("great buildings", "invented", "Overture Maps, Wikidata", f"{len(out):,} raised by rule on their mapped outlines as the page opens: their age and manner are the open catalogue's where it has them, what is carved on them is what is usual for their kind")
    return [r for i, r in enumerate(raw) if i not in gone]
