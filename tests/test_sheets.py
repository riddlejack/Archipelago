"""Laser surveys given away as two sheets: which file holds a spot, and what is a roof and what a crown."""

import numpy as np
from scipy import ndimage

from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources import sheets

NEAR = Grid(512, 1024)


def test_which_sheet_a_spot_lies_on():
    name = lambda urls: [u.rsplit("/", 1)[1] for u in urls]
    assert name(sheets._canada(Frame(43.6426, -79.3871), NEAR, "top")) == ["8_2-mosaic-1m-dsm.tif"]
    assert name(sheets._canada(Frame(49.3017, -123.1417), Grid(4096, 1024), "ground")) == ["2_3-mosaic-2m-dtm.tif"]
    assert name(sheets._zealand(Frame(-36.8485, 174.7633), NEAR, "ground")) == ["BA32.tiff"]
    assert name(sheets._zealand(Frame(-45.0312, 168.6626), NEAR, "top")) == ["CC11.tiff"]


def _town():
    x, z = NEAR.centres()
    ground = (.05 * x).astype(np.float32)
    h = np.zeros_like(ground)
    house = (np.abs(x) < 6) & (np.abs(z) < 9)
    h[house] = (8 - .7 * np.abs(x))[house]  # a gable
    tower = (np.abs(x - 60) < 12) & (np.abs(z) < 12)
    h[tower] = 40
    rng = np.random.default_rng(1)
    crown = np.zeros_like(house)
    for a, b in rng.uniform((-200, 60), (200, 200), (120, 2)):
        r2 = (x - a) ** 2 + (z - b) ** 2
        crown |= r2 < 16
        h = np.where(r2 < 16, np.maximum(h, 9 - r2 / 4 + rng.normal(0, .5, h.shape)), h)
    wire = np.abs(z + 100) < .6
    h[wire] = 9
    return ground, h.astype(np.float32), house, tower, crown, wire


def test_a_roof_lies_in_planes_and_a_crown_does_not():
    ground, h, house, tower, crown, wire = _town()
    s = sheets.rasters(ground, ground + h, NEAR.cell)
    inside = lambda m: ndimage.binary_erosion(m)
    for m in (house, tower):
        assert s.roof[inside(m)].mean() > .85 and (s.veg[inside(m)] > .4).mean() < .1
    assert s.roof[crown].mean() < .1 and s.veg[inside(crown)].min() >= .3
    assert (s.surface - s.ground)[wire].max() < .5  # nobody hangs a tree on a power line
    assert np.allclose((s.surface - s.ground)[inside(tower)], 40, atol=.1)
    assert s.intensity is None and s.measured.all() and not s.water.any()


def test_a_lake_is_level_and_nobody_flew_beyond():
    x, z = NEAR.centres()
    ground = np.where(z > 100, 3.0, 3 + .1 * (100 - z)).astype(np.float32) + 0 * x
    top = ground + np.where(z > 100, .8, 0)  # waves send some of it back
    ground[:, :100] = top[:, :100] = np.nan
    s = sheets.rasters(ground, top.astype(np.float32), NEAR.cell)
    lake = (z > 105) & (x > -400)
    assert s.water[lake].mean() > .95 and ((s.surface - s.ground)[lake] == 0).mean() > .99
    assert not s.measured[:, :90].any() and np.isfinite(s.ground).all()


def test_where_nobody_gives_such_sheets_none_are_asked_for():
    assert sheets.scan(Frame(41.8902, 12.4922), [NEAR], "IT") is None


def _tiff(url, what):
    """A box as a country's service cuts it out: its lower left corner is `w`, `s` of the address. The bare ground rises to the east, and a hall 12 m high stands in the middle."""
    import re
    import rasterio
    from rasterio.transform import from_origin
    a = [float(q) for q in re.search(r"BBOX=([\d.,]+)", url)[1].split(",")]
    n, m = (int(re.search(rf"{q}=(\d+)", url)[1]) for q in ("WIDTH", "HEIGHT"))
    cell = (a[2] - a[0]) / n
    assert abs(cell - (a[3] - a[1]) / m) < 1e-9 and cell == .5
    x, y = np.meshgrid(np.arange(n) * cell, np.arange(m) * cell)
    h = 30 + .01 * x
    if what == "MNS":
        h = h + 12 * ((np.abs(x - x.mean()) < 60) & (np.abs(y - y.mean()) < 20))
    with rasterio.MemoryFile() as f:
        with f.open(driver="GTiff", width=n, height=m, count=1, dtype="float32", nodata=-9999, transform=from_origin(a[0], a[3], cell, cell)) as d:
            d.write(h.astype(np.float32), 1)
        return f.read()


def test_a_box_cut_out_of_france_lies_where_it_belongs(monkeypatch):
    monkeypatch.setattr(sheets.net, "get", lambda url, **k: _tiff(url, "MNS" if "MNS" in url else "MNT"))
    key, [s] = sheets.scan(Frame(48.8530, 2.3499), [NEAR], "FR")
    assert key == "FR" and s.measured.all()
    x, z = NEAR.centres()
    h = s.surface - s.ground
    assert abs(h[(np.abs(x) < 50) & (np.abs(z) < 14)] - 12).max() < .1 and h[(np.abs(x) > 75) | (np.abs(z) > 35)].max() < .1


def test_england_is_asked_where_scotland_has_nothing(monkeypatch):
    asked = []
    monkeypatch.setitem(sheets.SQUARES, "GB", lambda *a: [])
    monkeypatch.setattr(sheets, "_served", lambda key, frame, g, what: asked.append((key, what)))
    assert sheets.scan(Frame(51.5055, -.0754), [NEAR], "GB") is None and set(asked) == {("EN", "ground"), ("EN", "top")}
    asked.clear()
    assert sheets.scan(Frame(57.412, -6.19), [NEAR], "GB") is None and not asked  # England has no sheets of Skye


def test_nothing_stands_on_a_river_but_its_bridge():
    import shapely
    flat = np.zeros((NEAR.n, NEAR.n), np.float32)
    s = sheets.rasters(flat, np.full_like(flat, 6), NEAR.cell)
    x, z = NEAR.centres()
    sheets.afloat([s, None], [NEAR, NEAR], [shapely.box(-600, -50, 600, 50)], [shapely.LineString([(0, -80), (0, 80)])])
    river, deck = (np.abs(z) < 45) & (np.abs(x) > 30), (np.abs(z) < 45) & (np.abs(x) < 15)
    assert not s.surface[river].any() and not s.roof[river | deck].any() and (s.surface[deck] == 6).all() and (s.surface[np.abs(z) > 60] == 6).all()


def test_a_british_square_says_where_it_lies():
    assert sheets.corner("NT27_1M_DSM_PHASE1.tif") == (320000.0, 670000.0, 10000.0)
    assert sheets.corner("NS16NE_50CM_DSM_PHASE3.tif") == (215000.0, 665000.0, 5000.0)
    assert sheets.corner("NG2003_50cm_DSM_ScotlandNationalLiDAR.tif") == (120000.0, 803000.0, 1000.0)
    assert sheets.corner("index.tif") is None
    for name in ("NT2", "NG2", "TQ3", "HY1", "NS5"):
        E, N, side = sheets.corner(name + "5")
        assert sheets._named(E + 1, N + 1) == name


def test_scotland_is_read_flight_by_flight_and_england_not_at_all(monkeypatch):
    held = ["phase-1/dsm/27700/gridded/NT27_1M_DSM_PHASE1.tif", "phase-1/dsm/27700/gridded/NT28_1M_DSM_PHASE1.tif", "phase-5/dsm/27700/gridded/NT27SE_50CM_DSM_PHASE5.tif"]
    monkeypatch.setattr(sheets, "_listed", lambda p: [f"lidar/{k}" for k in held if f"lidar/{k}".startswith(p)])
    got = [u.rsplit("/", 1)[1][:6] for u in sheets._scotland(Frame(55.9486, -3.1999), NEAR, "top")]
    assert got == ["NT27SE", "NT27_1"]
    assert sheets._scotland(Frame(51.5007, -.1246), NEAR, "top") == []
