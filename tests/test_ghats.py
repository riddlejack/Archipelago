"""River stairs and rajas' palaces of India."""

from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import ghats, rajput


def river(names, cc="IN"):
    """A straight shore along z: the river to the east, a bank that climbs nine metres to the west, a house 24 m from the water."""
    from photocopy.raster import Grid
    g = Grid(256., 512)
    x, z = g.centres()
    wet = x > 0
    h = np.where(wet, -3., np.clip(-x * .4, 0, 9)).astype(np.float32)
    f = lambda q, n=None: SimpleNamespace(geom=q, name=n, props={})
    near = {"place": [f(shapely.Point(-10, s), n) for n, s in names], "building": [f(shapely.box(-60, -20, -24, 20))]}
    w = SimpleNamespace(grids=[g], ground=[h], place={"cc": cc}, frame=SimpleNamespace(lat=25.3, lon=83.), note=lambda *a: None,
                        data={"wet": {0: wet}, "water_level": [np.zeros((512, 512), np.float32)], "near": near})
    return w


def test_a_shore_with_ghats_on_the_map_becomes_stairs_down_into_the_water():
    from photocopy import kit as K
    w = river([("Assi Ghat", -60), ("Ganga Mahal Ghat", 40)])
    ghats.plan(w)
    B = w.data["ghats"]
    assert len(B) > 4 and all(2.9 < q["top"] - q["water"] < 14 for q in B)
    for q in B:
        y = [v for _, v in q["steps"]]
        assert y[0] < q["water"] - 1 and abs(y[-1] - q["top"]) < .1 and max(np.diff(y)) < .25  # nobody needs a ladder
    ghats.dig(w)
    X, Z = np.full(60, -np.arange(60) * .4), np.full(60, 5.)
    y, low = ghats.treads(w, X, Z), w.grids[0].sample(w.ground[0], X, Z)
    on = y > -1e3
    assert on.sum() > 25 and ((y - low)[on] > .02).all() and ((y - low)[on] < .6).all()  # the ground lies under every tread, and close
    assert ghats.covers(w, X, Z)[on].all() and not ghats.covers(w, X[:1] - 90, Z[:1]).any()  # and no tree grows out of them
    out = K.Kit()
    ghats.stand(w, out)
    N = np.array(out.N)
    assert len(out.T) > 3000 and (N[:, 1] > .9).sum() > 1000


def test_only_where_people_go_down_to_a_holy_river():
    for names, cc in (([("Ghat View Hotel", 0)], "IN"), ([("Boat house", 0)], "IN"), ([("Assi Ghat", 0)], "US")):
        w = river(names, cc)
        ghats.plan(w)
        assert not w.data.get("ghats")


def test_a_raja_builds_a_raja_s_palace():
    k = lambda name, cc="IN", lat=25.3, lon=83., **p: rajput.known({"name": name, **p}, 800, cc, lat, lon)
    assert k("Man Singh Palace") and k("Amber Fort") and k("Hawa Mahal Annexe") and k("Lalgarh Palace")
    assert not k("Palace Hotel") and not k("Buckingham Palace", "GB") and not k("Marble Palace", lat=22.58, lon=88.36) and not k("Town Hall")


def test_a_palace_told_by_points_on_a_nameless_outline():
    f = lambda n: SimpleNamespace(geom=shapely.Point(0, 0), name=n, props={})
    w = lambda cc, *n: SimpleNamespace(place={"cc": cc}, data={"near": {"place": [f(q) for q in n]}})
    assert rajput.halls(w("IN", "Bada Mahal", "Cafe Mahal")).geometries.size == 1
    assert rajput.halls(w("IN", "Taj Mahal Restaurant", "OYO Palace Rooms")) is None and rajput.halls(w("GB", "Bada Mahal")) is None
