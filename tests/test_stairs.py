"""Steps: nothing of the slope under them may show between the treads."""

from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import stairs
from photocopy.raster import Grid


def _hill():
    g = Grid(32, 64)
    x, z = g.centres()
    rng = np.random.default_rng(3)
    h = (.42 * (x + 20).clip(0, 30) + .04 * rng.standard_normal(x.shape)).astype(np.float32)
    steps = SimpleNamespace(geom=shapely.LineString([(-18, 0), (6, 4)]), props={"class": "steps"}, name=None)
    w = SimpleNamespace(grids=[g], ground=[h], data={"near": {"segment": [steps]}})
    w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
    return w, h.copy()


def _treads(run, half):
    """Points all over the treads, each with the height it is built at (stairs.flight)."""
    at, n, y = run
    count = max(2, round((y[-1] - y[0]) / stairs.RISER))
    r = (y[-1] - y[0]) / count
    k = np.floor((y - y[0]) / r + .5).clip(0, count)
    o = np.linspace(-half, half, 7)
    p = at[None] + n[None] * o[:, None, None]
    return p[..., 0], p[..., 1], np.broadcast_to(y[0] + r * k + .05, p.shape[:2]), np.broadcast_to(k > 0, p.shape[:2])


def test_no_ground_shows_between_the_treads():
    w, was = _hill()
    (shape, t), = stairs.things(w)
    x, z, top, built = _treads(t["run"], t["wide"] / 2)
    assert (w.height(x, z) > top)[built].any()  # what it was like
    stairs.sink(w)
    assert (w.height(x, z) < top)[built].all()
    X, Z = w.grids[0].centres()
    away = shapely.distance(shape, shapely.points(X, Z)) > 1
    assert np.array_equal(w.ground[0][away], was[away])


def test_the_steps_stay_where_they_are_when_the_town_is_raised_again():
    w, _ = _hill()
    before = stairs.things(w)[0][1]["run"][2]
    stairs.sink(w)
    once = w.ground[0].copy()
    assert np.allclose(stairs.things(w)[0][1]["run"][2], before, atol=1e-3)
    stairs.sink(w)
    assert np.allclose(w.ground[0], once, atol=1e-3)


def test_whoever_walks_up_stands_on_the_treads():
    w, _ = _hill()
    assert (stairs.treads(w, np.zeros(1), np.zeros(1)) < -1e3).all()
    stairs.sink(w)
    y = stairs.treads(w, np.array([-6., 0, 0]), np.array([2., 3., 20.]))
    assert abs(y[0] - .42 * 14) < .25 and abs(y[1] - .42 * 20) < .25 and y[2] < -1e3


def test_a_stair_beside_a_wide_terrace_is_as_broad_as_its_slope():
    """Both stairs lead to a square 60 m wide. One climbs a bank as wide as the square, the other a path beside a drop."""
    def wide(ground):
        w, _ = _hill()
        w.ground[0] = ground(*w.grids[0].centres()).astype(np.float32)
        w.data["near"]["segment"][0].geom = shapely.LineString([(-14, 0), (0, 0)])
        w.data["near"]["land_use"] = [SimpleNamespace(geom=shapely.box(0, -30, 30, 30), props={"class": "plaza"}, name=None)]
        return stairs.things(w)[0][1]["wide"]
    bank = lambda x, z: .4 * (x + 14).clip(0, 14)
    assert wide(bank) > 30
    assert wide(lambda x, z: bank(x, z) - 8 * (np.abs(z) > 4)) < 9


def test_no_stair_ends_in_a_cliff():
    w, _ = _hill()
    x, z = w.grids[0].centres()
    w.ground[0] = w.ground[0] + np.where(np.hypot(x - 11, z - 5) < 4.5, 9, 0).astype(np.float32)
    assert len(stairs.things(w)) == 1  # there is a way round the rock
    w.ground[0] = w.ground[0] + np.where(x > 6.8, 9, 0).astype(np.float32) + np.where((x > 0) & (np.abs(z - 4) > 1.6), 9, 0).astype(np.float32)
    assert not stairs.things(w)


def test_no_steps_up_a_lump_beside_a_cliff():
    g = Grid(32, 64)
    x, z = g.centres()
    face = (z > 2) & (x > 3)
    for beyond, stand in ((0., False), (3., True)):  # falls back behind its top, or goes on level
        h = np.where(x > 3, np.where(x < 5, 3., beyond), np.clip(x * 1., 0, 3)) + 20. * face
        steps = SimpleNamespace(geom=shapely.LineString([(0, 0), (3.6, 0)]), props={"class": "steps"}, name=None)
        w = SimpleNamespace(grids=[g], ground=[h.astype(np.float32)], data={"near": {"segment": [steps]}, "cliff": {0: face}})
        w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
        assert bool(stairs.things(w)) == stand


def test_the_stair_before_a_cathedral_is_as_broad_as_its_doors_and_of_its_stone():
    """Brussels: the map has a line of six metres and says nothing of its breadth, and walls of a terrace on either side."""
    from photocopy import embank
    w, _ = _hill()
    f = w.data["near"]["segment"][0]
    f.geom = shapely.LineString([(-8, 0), (-2, 0)])
    x, _ = w.grids[0].centres()
    w.ground[0] = (.3 * (x + 8).clip(0, 6)).astype(np.float32)
    house = SimpleNamespace(geom=shapely.box(12, -20, 90, 20), props={"class": "cathedral", "subtype": "religious"}, name="St")
    w.place, w.frame = {"cc": "BE"}, SimpleNamespace(latlon=lambda x, z: (50.0, 4.0))
    narrow = stairs.things(w)[0][1]["wide"]
    w.data["near"]["building"] = [house]
    shape, p = stairs.things(w)[0]
    assert narrow < 4 and 20 < p["wide"] < 32
    w.data["embanked"] = [(np.array([[-9.0, s * 6.0], [0.0, s * 6.0]]),) for s in (-1, 1)]
    assert 9 < stairs.things(w)[0][1]["wide"] < 12
    told = embank.before_a_church(w, shape)
    assert told["dressed"] and told["stone"].startswith("#") and len(told["stone"]) == 7
    w.data.pop("minsters")
    house.props["facade_material"] = "brick"
    assert not embank.before_a_church(w, shape)


def test_a_pavement_makes_room_for_the_steps_that_climb_along_it():
    from photocopy.sources.overture import Feature
    g = Grid(64, 128)
    x, z = g.centres()
    flight = Feature(shapely.LineString([(-12, .8), (12, .8)]), {"class": "steps"})
    across = Feature(shapely.LineString([(24, .5), (24, 9)]), {"class": "steps"})
    n = 31
    k = np.column_stack([np.linspace(-30, 30, n), np.zeros(n), np.zeros(n), np.ones(n), np.full(n, 5.), np.full(n, .12), np.linspace(0, 60, n), np.zeros(n)]).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[(.2 * (x + 30)).astype(np.float32)], data={"near": {"segment": [flight, across]}})
    w.height = lambda a, b: g.sample(w.ground[0], np.asarray(a, float), np.asarray(b, float))
    points, yards, steps = stairs.beside(w, k, [[0, n, 3]], [shapely.box(-40, 5.2, 40, 15)])
    lies = w.data["near"]["segment"][0]
    wide = lies.props["width_rules"][0]["value"]
    assert lies.geom.bounds[1] - wide / 2 >= stairs.CURB - .02  # the steps are clear of the kerb: they reached over it by 20 cm
    assert flight.geom.bounds[1] == .8 and w.data["near"]["segment"][1] is across  # (one that leads away from the street is none of its pavement)
    strip = lambda p: shapely.Polygon(np.concatenate([p[:, :2], (p[:, :2] + p[:, 2:4] * p[:, 4:5])[::-1]]))
    now = strip(points)
    assert now.intersection(steps).area < .02 * steps.area < strip(k).intersection(steps).area
    left = shapely.union_all([q for q, _ in yards])
    assert {s for _, s in yards} == {3} and left.intersection(steps).area < .01 and strip(k).difference(shapely.union_all([now, steps, left])).area < 2  # nothing is left bare
    w.data["sidewalks"], w.data["kerbs"] = [now], points
    built = [t for q, t in stairs.things(w) if q.centroid.x < 20]
    assert sum(np.hypot(*(t["run"][0][-1] - t["run"][0][0])) for t in built) > 22
    assert stairs.beside(w, k[:0], [], [])[2] is None


def test_a_bank_between_steps_and_a_house_in_town_is_planted():
    g = Grid(32, 64)
    steps = SimpleNamespace(geom=shapely.LineString([(0, -20), (0, 20)]), props={"class": "steps"})
    house = SimpleNamespace(geom=shapely.box(3, -15, 13, 15), props={})
    w = SimpleNamespace(grids=[g], data={"near": {"segment": [steps], "building": [house]}}, place={"cc": "US"})
    with pytest.MonkeyPatch.context() as m:
        m.setattr(stairs.folk, "where", lambda w: SimpleNamespace(town=.9))
        on = stairs.banks(w, g)
        x, z = g.centres()
        assert on[(np.abs(x - 2.5) < .6) & (np.abs(z) < 14)].all() and not on[(x < -8) | (np.abs(z) > 27)].any()
        m.setattr(stairs.folk, "where", lambda w: SimpleNamespace(town=.2))
        assert stairs.banks(w, g) is None  # in open country it may well be rock


def test_the_ground_between_a_streets_steps_and_a_house_lies_as_high_as_the_steps(monkeypatch):
    g = Grid(32, 64)
    x, z = g.centres()
    h = np.where(x > 4, 5., np.clip((x - 1.5) / 2.5, 0, 1) * 5).astype(np.float32)  # the yard behind the house, smeared out over its front wall at x = 4
    steps = SimpleNamespace(geom=shapely.LineString([(0, -20), (0, 20)]), props={"class": "steps", "pavement": True, "width_rules": [{"value": 1.6}]})
    house = SimpleNamespace(geom=shapely.box(4, -15, 14, 15), props={})
    w = SimpleNamespace(grids=[g], ground=[h], data={"near": {"segment": [steps], "building": [house]}}, place={"cc": "US"})
    w.height = lambda x, z: g.sample(w.ground[0], np.asarray(x, float), np.asarray(z, float))
    monkeypatch.setattr(stairs.folk, "where", lambda w: SimpleNamespace(town=.9))
    assert stairs.fronts(w) > 60
    a = np.linspace(-12, 12, 20)
    assert max(w.height(np.full(20, t), a).max() for t in (1.5, 2.5, 3.5, 4)) < 1.4
    assert w.height([9.], [0.])[0] == 5  # the house stands on what it stood on


def test_a_planted_bank_becomes_a_bed_clear_of_the_house():
    from photocopy import garden
    g = Grid(32, 128)
    x, z = g.centres()
    house = SimpleNamespace(geom=shapely.box(3, -15, 13, 15), props={})
    w = SimpleNamespace(grids=[g], data={"near": {"building": [house]}})
    b, = stairs.whole(w, (x > 1) & (x < 5) & (np.abs(z) < 10), g)
    assert 1 < b.bounds[0] < 1.2 and abs(b.bounds[2] - 2.9) < .1 and b.area > 30
    assert stairs.whole(w, x > 99, g) == []
    w.data["banked"] = [b]
    (bed, _, full), = garden._beds(w)
    assert full and bed.equals(b)


def test_a_pavement_that_grazes_a_flight_takes_no_steps_out_of_its_middle():
    line = shapely.LineString([(0, 0), (10, 0), (10, 10)])
    cut = lambda *holes: [q for q in line.difference(shapely.union_all([shapely.Point(p).buffer(r) for p, r in holes])).geoms]
    (one,) = stairs._unbroken(line, cut(((8, .2), .5)))
    assert one.equals(line)
    ends = stairs._unbroken(line, cut(((8, .2), .5), ((10, 6), 2)))  # but where a street goes through they end
    assert len(ends) == 2 and ends[0].length == pytest.approx(14) and ends[1].length == pytest.approx(2)
