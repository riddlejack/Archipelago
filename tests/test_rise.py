"""The list of Google's squares of measured heights, and that the drafts' reader takes a name apart the way it was packed."""
import json
import re
import struct
from pathlib import Path

import pytest

from photocopy import rise

READER = Path(__file__).resolve().parents[1] / "viewer" / "src" / "draft" / "rise.ts"
LAGOS = (32631, 535200.0, 731400.0, "103bc_2023_06_30/tile_shazo_x29JA.tif")


def test_packed_by_zone_and_two_hundred_kilometres(tmp_path):
    across = (32631, 535200.0, 805000.0, "103bd_2023_06_30/tile_AAAAAAAAAAE.tif")  # over the line at 800 km
    index = rise.pack([LAGOS, across, (32723, 100000.0, 7400000.0, "95_2023_06_30/tile_-_-_-_-_-_8.tif")], tmp_path)
    assert index == {"32631_3": 2, "32631_4": 1, "32723_36": 1} == json.loads((tmp_path / "tall/rise/index.json").read_text())
    b = (tmp_path / "tall/rise/32631_3.bin").read_bytes()
    assert len(b) == 2 * rise.ROW.itemsize == 40
    x, y, cell = struct.unpack_from("<iiI", b)
    assert (x, y, f"{cell:08x}".rstrip("0")) == (535200, 731400, "103bc")


def test_an_unknown_name_is_not_passed_over(tmp_path):
    with pytest.raises(ValueError):
        rise.pack([(32631, 0.0, 0.0, "103bc_2022_06_30/tile_shazo_x29JA.tif")], tmp_path)


def test_the_browser_reads_the_same_rows():
    s = READER.read_text()
    said = {k: int(v.replace("_", "")) for k, v in re.findall(r"\b(SIDE|TALL|ROW) = ([\d_]+)", s)}
    assert said == {"SIDE": rise.SIDE, "TALL": rise.TALL, "ROW": rise.ROW.itemsize}
    assert f"DAY = '{rise.DAY}'" in s and rise.BUCKET in s
