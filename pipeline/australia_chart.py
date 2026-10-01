"""The Australia room's coast chart (October 1, 2026): the coastline, the stacks and islets, the beaches and
the places named on the rail's chart strip, from Gibson Steps to Loch Ard Gorge, from OpenStreetMap.

CLI:
    python3 -m pipeline.australia_chart            # fetch once (cached beside the output), write chart.json
    python3 -m pipeline.australia_chart --refetch  # ask Overpass again

Writes site/src/atmosphere/records/generated/australia/chart.json: the request (Overpass URL and query), when it
was fetched, OSM's own timestamp and licence notice (ODbL), and, in longitude/latitude:
- coast: the mainland coastline, OSM's coastline ways joined end to end (land on their left, by OSM's rule);
- islets: every closed coastline way inside the box (the stacks and islets: the Twelve Apostles' stacks,
  the Razorback, the Island Archway, Muttonbird Island, ...), with a name where OSM has one;
- beaches: the named beach areas;
- places: the few named points the chart labels.
The site draws it (_Chart.astro); nothing here is drawn or invented.
"""

import json
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "src" / "atmosphere" / "records" / "generated" / "australia" / "chart.json"
CACHE = ROOT / "pipeline" / "conditions_cache" / "australia-chart-overpass.json"
API = "https://overpass-api.de/api/interpreter"
# south, west, north, east: Gibson Steps beach (143.112 E) to past Loch Ard Gorge (143.070 E), with margin
BBOX = (-38.690, 143.045, -38.630, 143.135)
QUERY = (
    "[out:json][timeout:60];("
    'way["natural"="coastline"]({b});'
    'way["place"="islet"]({b});'
    'nwr["natural"="beach"]["name"]({b});'
    'nwr["natural"~"bay|cliff|peninsula"]["name"]({b});'
    'node["tourism"="viewpoint"]["name"]({b});'
    ");out geom;"
).replace("{b}", ",".join(str(x) for x in BBOX))


def fetch(refetch: bool) -> dict:
    if CACHE.exists() and not refetch:
        return json.loads(CACHE.read_text())
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    req = urllib.request.Request(API, data=body, headers={"User-Agent": "jackriddle-site-pipeline/1.0 (personal photography site)"})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = json.loads(r.read().decode())
    data["_fetched_at"] = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps(data))
    return data


def r6(x: float) -> float:
    return round(x, 6)


def join(ways: list[list[tuple[float, float]]]) -> list[list[tuple[float, float]]]:
    """Join open ways that share end nodes into the longest chains (OSM coastline ways run land-on-left)."""
    chains = [list(w) for w in ways]
    merged = True
    while merged:
        merged = False
        for i in range(len(chains)):
            for j in range(len(chains)):
                if i != j and chains[i] and chains[j] and chains[i][-1] == chains[j][0]:
                    chains[i] = chains[i] + chains[j][1:]
                    chains[j] = []
                    merged = True
        chains = [c for c in chains if c]
    return sorted(chains, key=len, reverse=True)


def main() -> None:
    data = fetch("--refetch" in sys.argv)
    els = data["elements"]
    geom = lambda e: [(r6(p["lon"]), r6(p["lat"])) for p in e.get("geometry", [])]  # noqa: E731
    open_coast, islets, beaches, places = [], [], [], []
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and (t.get("natural") == "coastline" or t.get("place") == "islet"):
            g = geom(e)
            if len(g) > 2 and g[0] == g[-1]:
                islets.append({"name": t.get("name"), "osm": f"way/{e['id']}", "ring": g})
            elif t.get("natural") == "coastline":
                open_coast.append(g)
        elif t.get("natural") == "beach" and e["type"] == "way":
            beaches.append({"name": t.get("name"), "osm": f"way/{e['id']}", "ring": geom(e)})
        elif e["type"] == "node" and t.get("name"):
            places.append({"name": t["name"], "kind": t.get("tourism") or t.get("natural"), "osm": f"node/{e['id']}", "lon": r6(e["lon"]), "lat": r6(e["lat"])})
    coast = join(open_coast)
    out = {
        "$comment": "Written by pipeline/australia_chart.py; do not edit by hand.",
        "room": "australia",
        "dataset": {
            "name": "OpenStreetMap",
            "licence": "Open Database Licence (ODbL) 1.0",
            "licence_url": "https://opendatacommons.org/licenses/odbl/1-0/",
            "notice": data.get("osm3s", {}).get("copyright", "© OpenStreetMap contributors, ODbL"),
            "attribution": "© OpenStreetMap contributors",
            "copyright_url": "https://www.openstreetmap.org/copyright",
        },
        "request": {
            "url": API,
            "query": QUERY,
            "fetched_at": data.get("_fetched_at"),
            "osm_base": data.get("osm3s", {}).get("timestamp_osm_base"),
        },
        "bbox": {"south": BBOX[0], "west": BBOX[1], "north": BBOX[2], "east": BBOX[3]},
        "coast": coast,
        "islets": islets,
        "beaches": beaches,
        "places": sorted(places, key=lambda p: p["lon"], reverse=True),
    }
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(f"chart.json: {len(coast)} coast chains ({[len(c) for c in coast][:6]}), {len(islets)} islets, {len(beaches)} beaches, {len(places)} places")


if __name__ == "__main__":
    main()
