"""The madrasas, mosques and mausoleums of Central Asia and Iran (registan.py): what the map's parts are taken for, and what is put together where it has none."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import kit as K, registan as R
from photocopy.sources.overture import Feature


def _box(x0, z0, x1, z1, hole=None):
    return shapely.Polygon(shapely.box(x0, z0, x1, z1).exterior.coords, [shapely.box(*hole).exterior.coords] if hole else None)


def _disc(x, z, r):
    return shapely.Point(x, z).buffer(r, 5)


def _world(buildings, parts=(), cc="UZ", lat=39.65, lon=66.97):
    near = {"building": [Feature(g, {"id": f"b{i}", "names": {"primary": n}, **p}) for i, (g, n, p) in enumerate(buildings)],
            "building_part": [Feature(g, {"id": f"p{i}", "building_id": "b0", "height": h, **p}) for i, (g, h, p) in enumerate(parts)]}
    notes = []
    w = SimpleNamespace(data={"near": near, "mid": {"building": list(near["building"])}}, frame=SimpleNamespace(lat=lat, lon=lon), note=lambda *a, **k: notes.append(a), notes=notes)
    return w, R.take(w, cc, [])


WINGS = _box(-30, -40, 30, 40, hole=(-15, -20, 15, 20))
MEASURED = [(WINGS, 12.0, {}), (_box(-35, -14, -30, 14), 32.0, {}), (_box(-16, -6, -13, 6), 15.0, {}), (_disc(-20, 30, 4), 24.0, {}), (_disc(-32, -42, 1.7), 33.0, {}),
            *((_disc(-20, -30, r), h, {}) for r, h in ((4.5, 20.0), (3.5, 22.0), (2.0, 24.0)))]


def test_parts_are_known_by_their_shapes():
    w, _ = _world([(WINGS, "Sherdor madrasasi", {"has_parts": True})], MEASURED)
    q, = w.data["tombs"]
    plan = q["plan"]
    assert q["measured"] and q["sort"] == "school"
    assert [p["top"] for p in plan["portals"]] == [32.0, 15.0]
    out, court = plan["portals"]
    assert np.allclose(out["way"], (-1, 0), atol=1e-6) and np.allclose(court["way"], (1, 0), atol=1e-6)  # one looks at the square, the other into the court
    assert len(plan["domes"]) == 2 and {round(d[4]) for d in plan["domes"]} == {24} and all(d[3] == 12 for d in plan["domes"])  # a stack of rings is one dome, and stands on the wings
    assert len(plan["minarets"]) == 1 and plan["minarets"][0][3] == 33
    assert w.data["near"]["building"] == [] and w.data["near"]["building_part"] == [] and w.data["mid"]["building"] == []


@pytest.mark.parametrize("name,sort,domes", [("Allakuli-xon madrasasi", "school", 0), ("مسجد جامع", "mosque", 1), ("Pahlavon Mahmud maqbarasi", "tomb", 1), ("мечеть", "mosque", 1)])
def test_a_bare_outline_gets_a_plan(name, sort, domes):
    w, _ = _world([(_box(-20, -25, 20, 25), name, {}), (_box(24, -25, 60, 25), "", {})])
    q, = w.data["tombs"]
    assert q["sort"] == sort and not q["measured"] and len(q["plan"]["domes"]) == domes
    front = max(R._outward(q), key=lambda p: p["top"])
    assert front["way"][0] < .5  # not towards the house four metres off
    assert any("inferred" in n for n in w.notes)


def test_others_are_left_alone():
    for name, cc in (("Bibikhanum hotel", "UZ"), ("Madrasa restaurant", "UZ"), ("Do'kon", "UZ"), ("Sherdor madrasasi", "TR")):
        w, gone = _world([(_box(-20, -25, 20, 25), name, {})], cc=cc)
        assert "tombs" not in w.data and len(w.data["near"]["building"]) == 1 and gone == []


def test_cyrillic_twins():
    assert R.SCHOOL.search(R.plain("Ulug'bek mаdrаsasi"))  # with two Russian letters in it, as the map has it


def test_built_of_sound_faces():
    w, _ = _world([(WINGS, "Sherdor madrasasi", {"has_parts": True})], MEASURED)
    M = K.Kit()
    R.build(M, w.data["tombs"][0], 100.0)
    P = np.array(M.P)
    assert np.isfinite(P).all() and 3000 < len(M.T) < 60000
    assert 100 - R.DOWN - .01 <= P[:, 1].min() and P[:, 1].max() < 137
    out = K.pack(M)
    tiles = out["stuff"] == K.FAIENCE
    code = out["size"][tiles].astype(int)
    assert tiles.mean() > .5 and set((code % 128) // 16) == set(range(8))
    lit = np.isin((code % 128) // 16, (R.ANGULAR, R.CHAIN, R.SCRIPT)) & (code < 128)
    assert (out["arc"][tiles][lit] > -1e4).all()  # every band knows how far along it is


def test_bands_fit_their_pattern():
    for wide in (.25, .33, .5, .9, 1.6):
        s = R.snap(wide)
        assert abs(s / wide - 1) < .1 and 2 ** ((R.scale(R.CHAIN, s) - 8) / 4) == pytest.approx(s)


def test_many_small_portals_far_off_are_no_view():
    """Two dozen of them, each too small to look at, once stopped the build of Bukhara."""
    from types import SimpleNamespace as N
    import datetime
    w = N(data={"near": {}, "tombs": []}, frame=N(lat=39.77, lon=64.41), when=datetime.datetime(2025, 5, 1, 7, tzinfo=datetime.timezone.utc), grids=[N(contains=lambda x, z, m: True)])
    for i in range(24):
        a = i / 24 * 6.283
        x, z = 390 * np.cos(a), 390 * np.sin(a)
        w.data["tombs"].append({"kind": "registan", "poly": shapely.box(x - 12, z - 12, x + 12, z + 12), "measured": False, "called": "", "name": "", "plan": {"portals": [], "domes": [], "minarets": [], "wings": []}})
    real = R._outward
    try:
        R._outward = lambda q: [dict(a=np.array([q["poly"].centroid.x - 4, q["poly"].centroid.y]), b=np.array([q["poly"].centroid.x + 4, q["poly"].centroid.y]), way=np.array([0., 1.]), top=8.0)]
        assert isinstance(R.views(w, 60), list)
    finally:
        R._outward = real


def test_no_roof_lies_across_a_portal_s_niche():
    w = SimpleNamespace(data={"near": {"building": [Feature(shapely.box(-40, -30, 40, 30), {"names": {"primary": "Miri Arab madrasasi"}, "id": "a"})]}}, frame=SimpleNamespace(lat=39.77, lon=64.41), note=lambda *a: None)
    R.take(w, "UZ", [])
    q = w.data["tombs"][0]
    M = K.Kit()
    R.build(M, q, 0.0)
    p, roof = max(q["plan"]["portals"], key=lambda p: p["top"]), q["plan"]["wings"][0][2] - .05
    m = (p["a"] + p["b"]) / 2 - p["way"] * 2
    P, T = np.asarray(M.P), np.asarray(M.T)
    flat = T[(np.abs(P[T][:, :, 1] - roof) < 1e-3).all(1)]
    assert len(flat) and not any(shapely.Polygon(P[t][:, [0, 2]]).buffer(1e-6).contains(shapely.Point(*m)) for t in flat)


TWO = {"height": 13.0, "num_floors": 2}
ROUND = [(_box(-60, -120, -48, 120), "", TWO), (_box(48, -120, 60, -6), "", TWO), (_box(48, 7, 60, 120), "", TWO)]  # a square 96 m wide between arcades, with one gap on its east side
DOMED = (_box(60, -20, 100, 20), "مسجد شیخ لطف الله", {"height": 32.0, "has_parts": True})


def test_the_arcades_of_a_great_square():
    w, _ = _world([DOMED, *ROUND, (_box(-200, -30, -188, 90), "", {"height": 13.0, "num_floors": 4}), (_box(-160, -8, -150, 4), "", TWO)], cc="IR", lat=32.66, lon=51.68)
    rows = [q for q in w.data["tombs"] if q["sort"] == "row"]
    assert len(rows) == 3 and all(q["tall"] == 13 for q in rows) and len(w.data["near"]["building"]) == 2  # flats of four floors and a house stay what they are
    M = K.Kit()
    R.build(M, rows[0], 0.0)
    P, F, N = np.asarray(M.P), np.asarray(M.T), np.asarray(M.N)
    panes = [t for t in F if abs(N[t[0]][1]) < .1 and -52 < P[t][:, 0].mean() < -49 and 1 < P[t][:, 1].mean() < 12]
    back = [t for t in F if P[t][:, 0].max() < -57]
    assert len(panes) > 1000 and len(back) < .1 * len(panes)  # its niches look at the square, not at the lane behind


def test_one_row_makes_no_square():
    w, _ = _world([DOMED, ROUND[0]], cc="IR", lat=32.66, lon=51.68)
    assert [q["sort"] for q in w.data["tombs"]] == ["mosque"]


def test_the_way_in_lies_between_the_arcades():
    w, _ = _world([DOMED, *ROUND], [(_disc(82, 0, 11), None, {})], cc="IR", lat=32.66, lon=51.68)
    q = next(q for q in w.data["tombs"] if q["sort"] == "mosque")
    p, = q["plan"]["portals"]  # and under so wide a dome there is no court, with niches of its own
    m = (p["a"] + p["b"]) / 2
    assert p["way"][0] < -.99 and -6 < m[1] < 7 and np.hypot(*(p["b"] - p["a"])) < 13
