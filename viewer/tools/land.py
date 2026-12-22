"""Makes viewer/public/atlas/land.json from Natural Earth's 1:50m land, lakes and borders (public domain).

python viewer/tools/land.py FOLDER_WITH_THE_THREE_GEOJSON_FILES
https://github.com/nvkelso/natural-earth-vector (geojson/ne_50m_land, _lakes, _admin_0_boundary_lines_land)
"""
import json
import sys
from pathlib import Path

import shapely
from shapely.geometry import shape

K = 100  # hundredths of a degree, kept as steps from point to point


def lines(name, tol, small):
    out = []
    for f in json.loads((Path(sys.argv[1]) / f"{name}.geojson").read_text())["features"]:
        for g in shapely.get_parts(shape(f["geometry"]).simplify(tol)):
            if g.geom_type == "Polygon" and g.area < small:
                continue
            for r in [g.exterior, *g.interiors] if g.geom_type == "Polygon" else [g]:
                flat, last = [], (0, 0)
                for x, y in r.coords:
                    p = (round(x * K), round(y * K))
                    if flat and p == last:
                        continue
                    flat += [p[0] - last[0], p[1] - last[1]]
                    last = p
                if len(flat) > 4:
                    out.append(flat)
    return out


doc = dict(k=K, land=lines("ne_50m_land", 0.03, 0.004), lakes=lines("ne_50m_lakes", 0.03, 0.05), borders=lines("ne_50m_admin_0_boundary_lines_land", 0.04, 0))
out = Path(__file__).parent.parent / "public" / "atlas" / "land.json"
out.write_text(json.dumps(doc, separators=(",", ":")))
print(out, out.stat().st_size, {k: len(v) for k, v in doc.items() if k != "k"})
