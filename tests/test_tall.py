"""The skyline's files (photocopy/tall.py): what the browser reads back out of them."""
import json

import numpy as np
import pytest

from photocopy import tall

pa = pytest.importorskip("pyarrow")


def _part(path, rows):
    import pyarrow.parquet as pq
    keys = ("height", "num_floors", "box", "subtype", "class", "is_underground")
    c = {k: [r[i] for r in rows] for i, k in enumerate(keys)}
    box = pa.array([dict(zip(("xmin", "xmax", "ymin", "ymax"), b)) for b in c.pop("box")])
    pq.write_table(pa.table({**{k: pa.array(v) for k, v in c.items()}, "bbox": box}), path)


def test_packed_by_square_degree_tallest_first(tmp_path):
    a = (-73.9861, -73.9853, 40.7480, 40.7488)
    _part(tmp_path / "0.parquet", [
        (381.0, None, a, "commercial", None, None),
        (None, 20.0, (-73.5004, -73.5, 40.5, 40.5003), None, None, None),
        (60.0, None, (151.2, 151.2003, -33.9, -33.8997), "residential", None, None),
        (90.0, None, a, None, "silo", None),  # no house
        (300.0, 4.0, a, None, None, None),  # a slip of the pen
    ])
    index = tall.pack([tmp_path / "0.parquet"], tmp_path)
    assert index == {"N40W074": 2, "S34E151": 1} == json.loads((tmp_path / "tall" / "index.json").read_text())
    rows = np.frombuffer((tmp_path / "tall" / "N40W074.bin").read_bytes(), tall.ROW)
    assert tall.ROW.itemsize == 9 and list(rows["high"]) == [3810, 660] and rows["use"][0] == 2
    assert abs(-74 + (rows["x"][0] + .5) / 65536 - -73.9857) < 2e-5 and abs(40 + (rows["y"][0] + .5) / 65536 - 40.7484) < 2e-5
    assert 60 < rows["wide"][0] < 72 and 85 < rows["deep"][0] < 93


def test_a_far_tower_does_not_end_cut_off_flat():
    """Hong Kong's from across the harbor were a row of punched cards. A low one, or one whose shape the map tells, gets nothing added."""
    from types import SimpleNamespace

    import numpy as np
    import shapely

    from photocopy import buildings as B, rooftops, roofs

    def top(seed, **k):
        M = B.Mesh()
        j = SimpleNamespace(**{**dict(height=150.0, laser=None, shape=None, tags={}, seed=seed), **k})
        rooftops.summit(j, M, [roofs.Block(shapely.box(0, 0, 34, 28), [(0.0, 0.0, j.height)])])
        return max((p[1] for p in M.P), default=j.height) - j.height
    tops = np.array([top(s) for s in range(60)])
    assert (tops > 3).mean() > .7 and tops.max() < 45 and len(np.unique(tops.round())) > 6
    assert top(3, height=60.0) == 0 == top(3, shape="pyramidal")
