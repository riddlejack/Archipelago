"""python ages.py EUROPE.json COUNTIES.json NUTS.geojson COUNTIES.shp: writes viewer/src/draft/ages.json, how old the buildings of a region are.

EUROPE.json and COUNTIES.json are the census by region (Eurostat, 2021, tables cens_21dwop_r3 and cens_21dwob_r3; US Census Bureau, American Community Survey
2019 to 2023, tables B25034 and B25024), as shares of homes; the other two are where those regions lie (GISCO, cb_2023_us_county_20m). A census counts homes and a
street shows buildings, so a house of two homes counts half and a home in a bigger one a quarter: about what a block takes of a street. Needs pyshp."""
import json
import sys
from pathlib import Path

import shapefile
from shapely.geometry import shape

OUT = Path(__file__).parents[2] / "src" / "draft" / "ages.json"


def split(new: float, one: float, few: float, many: float) -> tuple[int, int]:
    """Of a hundred buildings, how many are old, and how many are blocks of the time since 1945."""
    block = (many / 4) / max(one + few / 2 + many / 4, 1e-9)
    return round(100 * (1 - new)), round(100 * new * block)


def main(europe: str, counties: str, nuts: str, shp: str) -> None:
    E, U, out = json.loads(Path(europe).read_text()), json.loads(Path(counties).read_text()), {}
    for f in json.loads(Path(nuts).read_text())["features"]:
        d = E.get(f["properties"]["NUTS_ID"])
        if d and d.get("y1946_80") is not None and d.get("after_1980") is not None:
            k, p = d["kinds"], shape(f["geometry"]).representative_point()
            cc = {"EL": "GR", "UK": "GB"}.get(f["properties"]["CNTR_CODE"], f["properties"]["CNTR_CODE"])
            out.setdefault(cc, []).append([round(p.y, 1), round(p.x, 1), *split(d["y1946_80"] + d["after_1980"], *(k.get(q) or 0 for q in ("RES1", "RES2", "RES_GE3")))])
    for r in shapefile.Reader(shp).iterShapeRecords():
        d = U.get(r.record["GEOID"])
        if d and d.get("after_1980") is not None:
            p = shape(r.shape.__geo_interface__).representative_point()
            out.setdefault("US", []).append([round(p.y, 1), round(p.x, 1), *split(d["y1950_79"] + d["after_1980"], d["one_dwelling_detached"] + d["attached"] + d["mobile"], 0, d["two_to_nine"] + d["ten_and_more"])])
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print({c: len(v) for c, v in out.items()}, OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main(*sys.argv[1:])
