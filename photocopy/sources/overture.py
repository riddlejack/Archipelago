"""Overture Maps: buildings, roads, water, land use, trees and named places for the whole planet.

Overture merges OpenStreetMap, Microsoft and Google building footprints, and others. It is GeoParquet on a public
bucket, about 700 GB of it; a world needs a few MB. Files are sorted by place, so a small index of each file's bounds
finds the one or two that matter. The index is kept in the cache, and one ships with the package.
"""

from __future__ import annotations

import gzip
import json
import re
import unicodedata
import zlib
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .. import net
from ..geo import Frame
from . import laid

BUCKET = "overturemaps-us-west-2"
CREDIT = ("Overture Maps Foundation, © OpenStreetMap contributors and others (ODbL, CDLA)", "https://docs.overturemaps.org/attribution/")
SHIPPED = Path(__file__).with_name("overture-index.json.gz")

TYPES = {
    "building": "buildings", "building_part": "buildings", "infrastructure": "base", "land": "base", "land_cover": "base",
    "land_use": "base", "water": "base", "place": "places", "segment": "transportation",
}
COLUMNS = {
    "building": ["id", "names", "sources", "height", "min_height", "num_floors", "subtype", "class", "facade_color", "facade_material", "roof_material",
                 "roof_shape", "roof_direction", "roof_orientation", "roof_color", "roof_height", "has_parts", "is_underground", "geometry"],
    "building_part": ["id", "building_id", "height", "min_height", "num_floors", "facade_color", "facade_material", "roof_material", "roof_shape", "roof_direction",
                      "roof_orientation", "roof_color", "roof_height", "is_underground", "geometry"],
    "infrastructure": ["id", "names", "subtype", "class", "height", "surface", "source_tags", "geometry"],
    "land": ["id", "names", "subtype", "class", "elevation", "source_tags", "geometry"],
    "land_cover": ["id", "subtype", "geometry"],
    "land_use": ["id", "names", "subtype", "class", "surface", "source_tags", "geometry"],
    "water": ["id", "names", "subtype", "class", "is_salt", "is_intermittent", "source_tags", "geometry"],
    "place": ["id", "names", "categories", "basic_category", "operating_status", "confidence", "geometry"],
    "segment": ["id", "names", "subtype", "class", "subclass", "road_surface", "road_flags", "rail_flags", "width_rules", "level_rules", "access_restrictions", "sources", "geometry"],
}


def _fs():
    import pyarrow.fs as pafs
    return pafs.S3FileSystem(anonymous=True, region="us-west-2", request_timeout=60, connect_timeout=15)


def latest_release() -> str:
    xml = net.get(f"https://{BUCKET}.s3.amazonaws.com/", params={"list-type": "2", "delimiter": "/", "prefix": "release/"}, cache=False).decode()
    return sorted(re.findall(r"release/(\d{4}-\d\d-\d\d\.\d+)/", xml))[-1]


def _bounds(path: str):
    import pyarrow.parquet as pq
    with _fs().open_input_file(path) as f:
        md = pq.ParquetFile(f).metadata
        names = {md.schema.column(i).path: i for i in range(md.num_columns)}
        lo, hi = [1e9, 1e9], [-1e9, -1e9]
        for g in range(md.num_row_groups):
            rg = md.row_group(g)
            st = {k: rg.column(names["bbox." + k]).statistics for k in ("xmin", "ymin", "xmax", "ymax")}
            lo = [min(lo[0], st["xmin"].min), min(lo[1], st["ymin"].min)]
            hi = [max(hi[0], st["xmax"].max), max(hi[1], st["ymax"].max)]
    return [round(v, 4) for v in (*lo, *hi)]


def build_index(release: str, log=print) -> dict:
    import pyarrow.fs as pafs
    fs, idx = _fs(), {"release": release, "types": {}}
    for ty, theme in TYPES.items():
        files = [f.path for f in fs.get_file_info(pafs.FileSelector(f"{BUCKET}/release/{release}/theme={theme}/type={ty}")) if f.path.endswith(".parquet")]
        log(f"  indexing Overture {ty} ({len(files)} files)")
        idx["types"][ty] = [[f.rsplit("/", 1)[1], *b] for f, b in zip(files, net.many(_bounds, files, 32))]
    return idx


def index(log=print) -> dict:
    """The newest index that still points at files that exist."""
    latest = latest_release()
    mine = net.CACHE / f"overture-{latest}.json"
    if mine.is_file():
        return json.loads(mine.read_text())
    if SHIPPED.is_file():
        ship = json.loads(gzip.decompress(SHIPPED.read_bytes()))
        probe = net.get(f"https://{BUCKET}.s3.amazonaws.com/", params={"list-type": "2", "max-keys": "1", "prefix": f"release/{ship['release']}/"}, cache=False).decode()
        if "<Key>" in probe:
            return ship
    log(f"  reading the bounds of Overture release {latest} (once per release, a few minutes)")
    idx = build_index(latest, log)
    mine.parent.mkdir(parents=True, exist_ok=True)
    mine.write_text(json.dumps(idx))
    return idx


@dataclass
class Feature:
    geom: object  # shapely, world metres: x east, y = z south
    props: dict = field(default_factory=dict)

    @property
    def name(self) -> str | None:
        n = self.props.get("names")
        if not n or not n.get("primary"):
            return None
        own, en = n["primary"], dict(n.get("common") or {}).get("en")
        # a name in letters the reader may not have gets its English one in front
        return f"{en} ({own})" if en and en != own and not any("LATIN" in unicodedata.name(c, "") for c in own) else own


def query(ty: str, frame: Frame, half: float, idx: dict, classes: tuple[str, ...] | None = None, taller: float | None = None) -> list[Feature]:
    """Every feature of a type (of some classes only, or `taller` than so many metres) that touches the square, in world metres."""
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    import shapely
    w, s, e, n = frame.bbox(half)
    asked = zlib.crc32(",".join(COLUMNS[ty]).encode())  # what an older version kept may lack a column this one reads
    key = net.CACHE / "overture" / idx["release"] / f"{ty}{'' if classes is None else '-' + classes[0]}{'' if taller is None else f'-over{taller:g}'}_{w:.5f}_{s:.5f}_{e:.5f}_{n:.5f}_{asked:08x}.parquet"
    import pyarrow.parquet as pq
    if key.is_file():
        t = pq.read_table(key)
    else:
        files = [f"{BUCKET}/release/{idx['release']}/theme={TYPES[ty]}/type={ty}/{f}" for f, x0, y0, x1, y1 in idx["types"][ty]
                 if x0 <= e and x1 >= w and y0 <= n and y1 >= s]
        if not files:
            return []
        flt = (pc.field("bbox", "xmin") <= e) & (pc.field("bbox", "xmax") >= w) & (pc.field("bbox", "ymin") <= n) & (pc.field("bbox", "ymax") >= s)
        if classes:
            flt &= pc.field("class").isin(list(classes))
        if taller is not None:
            flt &= pc.field("height") > taller
        d = ds.dataset(files, filesystem=_fs(), format="parquet")
        cols = [c for c in COLUMNS[ty] if c in d.schema.names]
        try:
            t = d.to_table(columns=cols, filter=flt)
        except OSError as err:
            raise net.Unavailable(f"Overture: {err}") from err
        key.parent.mkdir(parents=True, exist_ok=True)
        pq.write_table(t, key)
    if t.num_rows == 0:
        return []
    geo = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))

    def to_world(c):
        x, z = frame.xz(c[:, 1], c[:, 0])
        return np.column_stack([x, z])

    geo = shapely.transform(geo, to_world)
    rows = t.drop_columns(["geometry"]).to_pylist()
    for p in rows if ty == "segment" else ():
        laid.tell(p)
        if on := p.pop("rail_flags", None):  # the map says of a railway's bridges and tunnels in a list of their own; whoever asks here looks in one
            p["road_flags"] = [*(p.get("road_flags") or []), *on]
    box = shapely.box(-half, -half, half, half)
    return [Feature(g, p) for g, p in zip(geo, rows) if g is not None and g.intersects(box)]
