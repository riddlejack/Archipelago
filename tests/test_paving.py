"""Kerbs, pavements, lanes and paint, on a made-up crossroads."""
from types import SimpleNamespace

import math

import numpy as np
import pytest
import shapely
from scipy import spatial

from photocopy import squares, surface, paving, stairs
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def road(points, c="residential", **props):
    return Feature(shapely.LineString(points), {"subtype": "road", "class": c, **props})


def town(cc="US", extra=()):
    """Two streets that cross, houses six metres back from their kerbs, and an alley between two of them."""
    streets = [road([(-90, 0), (0, 0)]), road([(0, 0), (90, 0)]), road([(0, -90), (0, 0)]), road([(0, 0), (0, 90)]), road([(45, 8), (45, 80)], "pedestrian")]
    houses = [Feature(shapely.box(sx * x - 9, sz * z - 9, sx * x + 9, sz * z + 9), {"id": f"{x}{z}{sx}{sz}"}) for x in (20, 60) for z in (20, 42, 64) for sx in (1, -1) for sz in (1, -1)]
    g = Grid(120, 240)
    w = SimpleNamespace(place={"cc": cc}, grids=[g], ground=[np.zeros((g.n, g.n), np.float32)], receipt=[], note=lambda *a: None, 
                           data={"near": {"segment": streets + list(extra), "building": houses, "infrastructure": []}, "scans": [None]})
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(x), np.atleast_1d(z))
    return w


def rows(w, r):
    return w.data["kerbs"][r[0]:r[0] + r[1]]


def test_kerbs_run_beside_the_road_and_look_away_from_it():
    w = town()
    paving.lay(w)
    kerbed = [rows(w, r) for r in w.data["kerb_runs"] if rows(w, r)[:, 5].max() > .08]
    assert sum(len(k) for k in kerbed) > 400
    k = np.concatenate(kerbed)
    k = k[abs(k[:, :2]).max(1) < 85]  # not across the ends
    streets = shapely.union_all([s.geom for s in w.data["near"]["segment"][:4]])
    d0 = shapely.distance(shapely.points(k[:, 0], k[:, 1]), streets)
    d1 = shapely.distance(shapely.points(k[:, 0] + k[:, 2], k[:, 1] + k[:, 3]), streets)
    assert d0.min() > 2.5 and (d1 > d0).mean() > .97
    assert np.hypot(k[:, 2], k[:, 3]) == pytest.approx(1, abs=1e-3)


def test_a_street_for_walking_is_paved_from_wall_to_wall():
    w = town("IT")
    paving.lay(w)
    lanes = [rows(w, r) for r in w.data["kerb_runs"] if rows(w, r)[:, 5].max() < .05]
    k = np.concatenate([q for q in lanes if abs(q[:, 0] - 45).max() < 12])
    wide = k[(k[:, 1] > 14) & (k[:, 1] < 26), 4]
    assert len(wide) and wide.max() < 30


def test_a_street_is_level_from_side_to_side():
    w = town("IT")
    x, z = w.grids[0].centres()
    w.ground[0] = (x * .1 + .2 * (z - 0) + .5 * (np.sin(x) * np.sin(z) > .6)).astype(np.float32)
    paving.lay(w)
    y = lambda x, z: float(w.height(x, z)[0])
    for at in (-60, -30, 30, 60):
        assert abs(y(at, 3) - y(at, -3)) < .5  # 1.2 m before
        assert y(at, 0) == pytest.approx(at * .1 + .1, abs=.35)  # and it still climbs


def test_a_country_paints_its_own_lines():
    colours = {cc: set(np.unique(town_paint(cc)[:, 6])) for cc in ("US", "FR")}
    assert paving.YELLOW not in colours["FR"]
    assert paving.WHITE in colours["US"]


def town_paint(cc):
    w = town(cc)
    paving.lay(w)
    return w.data["paint"]


def test_broad_steps_do_not_cross_a_street():
    steps = road([(-60, -100), (-60, -88)], "steps")
    w = town(extra=[steps])
    w.height = lambda x, z: np.asarray(z) * .2
    w.data["near"]["land_use"] = [Feature(shapely.box(-110, -88, 40, -70), {"class": "plaza"})]
    (shape, props), = stairs.things(w)
    streets = shapely.union_all([s.geom.buffer(3) for s in w.data["near"]["segment"][:4]])
    assert props["wide"] <= 36.1 and not shape.intersects(streets)


def test_slabs_lie_straight_and_turn_only_at_corners():
    """A kerb that runs east, bends round a corner and runs south has slabs laid two ways, and nothing between."""
    a = np.linspace(0, math.pi / 2, 7)[1:-1]
    p = np.concatenate([np.column_stack([np.arange(0, 20, 1.1), np.zeros(19)]), np.column_stack([20 + 5 * np.sin(a), 5 - 5 * np.cos(a)]), np.column_stack([np.full(19, 25.0), 5 + np.arange(0, 20, 1.1)])])
    way = np.unwrap(np.arctan2(*np.gradient(p, axis=0).T[::-1]))
    own = paving._straights(p, way)
    assert len(set(own)) == 2 and own[0] == own[17] and own[-1] == own[-18] and (np.diff(own) >= 0).all()


def test_a_pavement_seen_in_brick_is_cut_out_of_the_run():
    n = 21
    points = np.column_stack([np.arange(n) * 2., np.zeros(n), np.zeros(n), np.ones(n), np.full(n, 3.), np.full(n, .1), np.arange(n) * 2., np.zeros(n)])
    w = SimpleNamespace(data={"grounds": [dict(geom=shapely.box(9, -1, 21, 5), laid="bricks", colour=None)]})
    P, runs = paving.seen(w, points, [[0, n, paving.CONCRETE, .4, .4, .4, .5, .5, .5, .5, .5, .5, 0, .3]], lambda laid, x, z: (.1, .05, .04))
    assert [r[2] for r in runs] == [paving.CONCRETE, paving.BLOCKS, paving.CONCRETE] and sum(r[1] for r in runs) == len(P)
    assert [r[0] for r in runs] == [0, runs[0][1], runs[0][1] + runs[1][1]] and runs[1][3:6] == [.1, .05, .04]
    assert P[runs[1][0]].tolist() == P[runs[1][0] - 1].tolist()


def test_a_path_across_a_cliff_is_a_narrow_shelf():
    path = road([(-80, -60), (-30, -60)], "pedestrian")
    w = town("IT", [path])
    x, z = w.grids[0].centres()
    x, z = np.broadcast_arrays(x, z)
    w.ground[0] = np.where((x < -15) & (z < -30), (-60 - z) * 1.0, 0).astype(np.float32)
    paving.lay(w)
    assert 1.6 <= surface.width_of(path) <= 2.8
    e = np.linspace(-1, 1, 9)
    h = np.stack([w.height(np.full(9, q), -60 + e) for q in (-65, -55, -45)])
    assert np.ptp(h, axis=1).max() < .9  # where the slope had two metres


def test_an_open_place_ends_at_the_kerb():
    # a kerb along z = 0, the pavement 4 m broad on its south side; a place lies on the middle of it
    n = 41
    x = np.linspace(0, 40, n)
    points = np.column_stack([x, np.zeros(n), np.zeros(n), np.ones(n), np.full(n, 4.0), np.full(n, .14), x, np.zeros(n), np.zeros((n, 2)), np.full(n, .14)]).astype(np.float32)
    run = [0, n, paving.CONCRETE, .2, .2, .2, .3, .3, .3, .3, .3, .3, 0, .5, 1]
    k, runs = paving.border(None, points, [run], [(shapely.box(10.5, 0, 30.5, 20), paving.SLABS)], lambda laid, x, z: (.1, .1, .1))
    assert [r[2] for r in runs] == [paving.CONCRETE, paving.SLABS, paving.CONCRETE]
    assert sum(r[1] for r in runs) == len(k) and [r[0] for r in runs] == list(np.cumsum([0] + [r[1] for r in runs[:-1]]))
    a = k[runs[1][0]:runs[1][0] + runs[1][1]]
    assert (a[:-1, 4] <= paving.BORDER + 1e-6).all() and (a[:-1, 7] == 2).all() and (a[:, 5] > .1).all()  # it stands as high, and the place goes on behind it
    assert k[runs[0][0] + runs[0][1] - 1, 0] == a[0, 0]  # no gap between one and the next
    assert runs[0][-1] == runs[1][-1] == 1


def test_tar_stops_at_a_brick_street():
    side, drive = road([(-45, -80), (-45, 0)]), road([(45, 14), (45, 0)], "service")
    w = town("IT", [side, drive])
    for s in w.data["near"]["segment"][:2]:
        s.props["road_surface"] = [{"value": "paving_stones", "between": None}]
    paving.lay(w)
    P, I, _ = w.data["carriage"]
    tar = shapely.union_all([t for t in shapely.polygons(P[I][:, :, :2].astype(float)) if t.area > 1e-6])
    for x in (-45, 45, -70):  # a side street that ends there, a drive, and no other
        assert not tar.intersects(shapely.Point(x, 0).buffer(1.5))
    assert tar.contains(shapely.Point(-45, -30)) and tar.contains(shapely.Point(0, 0))  # but the crossing is of tar
    bricks = shapely.union_all([shapely.Polygon(np.concatenate([q[:, :2], (q[:, :2] + q[:, 2:4] * q[:, 4:5])[::-1]])) for r in w.data["kerb_runs"] if (q := rows(w, r))[:, 5].max() < .05])
    assert bricks.contains(shapely.Point(-45, 0).buffer(1.5))


def test_bricks_end_in_a_band_of_concrete_where_side_walks_are_poured():
    for cc, some in (("US", True), ("IT", False)):
        w = town(cc, [road([(-45, -80), (-45, 0)])])
        w.data["near"]["segment"][0].props["road_surface"] = [{"value": "paving_stones", "between": None}]
        paving.lay(w)
        flat = [(r, q) for r in w.data["kerb_runs"] if (q := rows(w, r))[:, 5].max() < .05]
        band = [q for r, q in flat if r[2] == paving.CONCRETE and r[1] == 2]
        assert bool(band) == some
        if some:  # it lies where the street opens, and the bricks begin behind it
            q = band[0]
            assert abs(abs(q[1, 0] - q[0, 0]) - paving.BAND) < .05 and (q[:, 4] > 5).all()
            ring = lambda q: shapely.Polygon(np.concatenate([q[:, :2], (q[:, :2] + q[:, 2:4] * q[:, 4:5])[::-1]])).buffer(0)
            assert all(ring(q).intersection(ring(o)).area < .05 for r, o in flat if o is not q and r[2] != paving.CONCRETE)


def test_bricks_reach_the_gutter_where_a_bed_only_comes_under_it(monkeypatch):
    plant = paving.planted

    def edge(bed):
        monkeypatch.setattr(paving, "planted", lambda w: plant(w) + bed)
        w = town("US")
        w.data["near"]["segment"][0].props["road_surface"] = [{"value": "paving_stones", "between": None}]
        paving.lay(w)
        q = max((q for r in w.data["kerb_runs"] if (q := rows(w, r))[:, 5].max() < .05), key=len)
        ends = np.concatenate([q[:, :2], q[:, :2] + q[:, 2:4] * q[:, 4:5]])
        return ends[(ends[:, 0] > -50) & (ends[:, 0] < -44), 1].max()

    whole = edge([])
    assert abs(edge([shapely.box(-52, whole - .12, -42, whole + 1)]) - whole) < .01  # it left a gap as broad as a hand
    assert whole - 1.1 < edge([shapely.box(-52, whole - .8, -42, whole + 1)]) < whole - .7  # a bed that does stand in the street keeps them off


def test_a_road_somebody_calls_brick_is_red_or_as_told():
    from photocopy import facades, touches
    for how, want in (({}, paving.BRICK), ({"colour": "#b08a50"}, facades.linear("#b08a50"))):
        for cls in ("residential", "pedestrian"):
            w = town("US", [road([(-45, -80), (-45, 0)], cls)])
            w.data["near"]["segment"][0].props["names"] = {"primary": "Palace Avenue"}
            touches._road(w, "Palace Avenue", {"road": "Palace Avenue", "surface": "bricks", **how})
            paving.lay(w)
            flat = [r for r in w.data["kerb_runs"] if r[2] == paving.BLOCKS and rows(w, r)[:, 5].max() < .05]
            assert flat and all(np.allclose(r[3:6], want, atol=.002) for r in flat), (cls, how)


def test_studs_lie_in_the_gaps_of_an_open_british_road():
    long = [road([(-110, 100), (110, 100)], "primary")]
    for cc, some in (("GB", True), ("FR", False)):
        w = town(cc, long)
        long[0].props["country"] = True
        paving.lay(w)
        kind, at = w.data["studs"]
        assert bool(at) == some
        if some:
            p, dash = np.array(at), w.data["paint"]
            assert kind == "iron" and abs(p[:, 1] - 100).max() < .2 and 17 < np.diff(np.sort(p[:, 0])).min() < 19
            dash = dash[abs(dash[:, 1] - 100) < .2]
            assert not any((min(a, b) - .3 < x < max(a, b) + .3) for x in p[:, 0] for a, b in dash[:, [0, 2]])


def test_a_street_is_cut_by_an_area_with_bits_hanging_on_it(monkeypatch):
    from shapely.geometry.base import BaseGeometry
    whole = BaseGeometry.difference

    def awkward(a, b, *more):  # as the library does with some streets round St Peter's Square
        if b.geom_type == "GeometryCollection":
            raise shapely.errors.GEOSException("Unable to determine overlay result geometry dimension")
        return whole(a, b, *more)
    monkeypatch.setattr(BaseGeometry, "difference", awkward)
    square = shapely.GeometryCollection([shapely.box(0, 0, 4, 4), shapely.LineString([(6, 0), (6, 4)])])
    line = shapely.LineString([(-2, 2), (9, 2)])
    assert paving._less(line, square).length == pytest.approx(7)




def test_a_word_on_the_road_stands_clear_of_the_stop_line():
    from photocopy import carriage, markings
    P, q = markings.Paint(), carriage.Way(np.array([[0., 0], [40, 0]]), [[-3, 3, "cars", 0]], "residential", 0, True, .3, 3.0, "", [])
    markings._word(P, q, "STOP", 10, 1.5, 1, .3, 2.0)
    r = np.array([row[:4] for row in P.rows], float)
    assert 9.9 < r[:, [0, 2]].min() and r[:, [0, 2]].max() < 12.5
    assert np.hypot(r[:, 2] - r[:, 0], r[:, 3] - r[:, 1]).max() < .6


def test_a_flight_of_steps_lies_level_and_so_does_the_foot_of_the_wall_beside_it():
    N = SimpleNamespace
    g = Grid(24, 192)
    x, z = g.centres()
    up = (.25 * x + np.where(z > 2, 1.8 * np.clip(z - 2, 0, 1), 0)).astype(np.float32)  # climbs along x; a survey's bank by the wall
    steps = N(geom=shapely.LineString([(-12, 0), (12, 0)]), props={"class": "steps"})
    house = N(geom=shapely.box(-12, 3.4, 12, 12), props={})
    w = N(grids=[g], ground=[up], data={"near": {"segment": [steps], "building": [house]}})
    w.height = lambda px, pz: g.sample(w.ground[0], px, pz)
    paving._paths(w)
    assert abs(w.height(0, 3.1) - w.height(0, 0)) < .4  # it was 1.8 m
    assert abs(w.height(6, 0) - w.height(-6, 0) - 3) < .1  # and climbs as before


def test_a_path_across_a_steep_hillside_is_a_shelf():
    N = SimpleNamespace
    g = Grid(24, 96)
    x, z = g.centres()
    path = N(geom=shapely.LineString([(-15, 0), (15, 0)]), props={"class": "pedestrian"})
    for up, less in ((1.1 * z, .35), (np.where(z > 0, 6., 0.), None)):  # a hillside, and the foot of a wall that a map is a step off from
        w = N(grids=[g], ground=[up.astype(np.float32)], data={"near": {"segment": [path], "building": []}})
        w.height = lambda px, pz: g.sample(w.ground[0], px, pz)
        paving._paths(w)
        lean = abs(w.height(0, 1.) - w.height(0, -1.)) / 2
        assert lean < less if less else lean > 2


def test_a_hole_the_survey_has_in_a_sidewalk_is_filled_and_steps_down_are_not():
    N = SimpleNamespace
    g = Grid(48, 96)
    x, z = g.centres()
    street = N(geom=shapely.LineString([(-46, 0), (46, 0)]), props={"class": "secondary", "width": 8})
    steps = N(geom=shapely.LineString([(20, 7), (30, 7)]), props={"class": "steps"})
    up = np.full(x.shape, 9.0)
    up[(abs(x) < 4) & (z > 5) & (z < 8)] = 2  # it fell through the deck there
    up[(x > 20) & (x < 30) & (z > 6) & (z < 8)] = 5
    up[z > 20] = 0  # the river
    w = N(grids=[g], ground=[up.astype(np.float32)], data={"near": {"segment": [street, steps]}}, note=lambda *a: None)
    paving._pits(w, N(kerbed=[street]))
    now = w.ground[0]
    assert now[(abs(x) < 4) & (z > 5) & (z < 8)].min() > 8.9
    assert (now[(x > 20) & (x < 30) & (z > 6) & (z < 8)] == 5).all() and (now[z > 20] == 0).all()


def test_a_walk_on_the_bank_beside_a_street_keeps_the_height_it_had(monkeypatch):
    N = SimpleNamespace
    g = Grid(48, 96)
    x, z = g.centres()
    monkeypatch.setattr(paving.surface, "width_of", lambda s: s.props["width"])
    street = N(geom=shapely.LineString([(-46, 0), (46, 0)]), props={"class": "service", "width": 6})
    up = np.clip(z - 3, 0, 4) * .45  # a street, a bank and a level park
    for middle, left in ((9, True), (5.2, False)):  # and a walk in the park, or one that is the street's own pavement
        walk = N(geom=shapely.LineString([(-30, middle), (30, middle)]), props={"class": "footway", "width": 2})
        w = N(grids=[g], ground=[up.astype(np.float32)], data={"near": {"segment": [street, walk], "building": []}})
        w.height = lambda px, pz: g.sample(w.ground[0], np.atleast_1d(px), np.atleast_1d(pz))
        was = w.ground[0].copy()
        paving._grade(w, [(street, 3 + 5)])
        now = w.ground[0].copy()
        assert abs(w.height(0, middle + 1) - w.height(0, middle - 1)) > .15 or not left  # hung down over the bank
        paving._shelved(w, was, [street])
        assert np.abs(w.ground[0] - now)[np.abs(z) < 4].max() == 0  # nothing of it on the street
        if left:
            assert abs(w.height(0, middle + 1) - w.height(0, middle - 1)) < .06 and abs(w.height(0, middle) - 1.8) < .1
        else:
            assert not w.data["shelves"] and np.allclose(w.ground[0], now)


def test_no_slab_climbs_a_wall_that_holds_up_a_bank():
    line = np.array([[0., 0.], [10., 0.]])
    w = SimpleNamespace(data={"embanked": [(line, np.full(2, 3.), np.zeros(2), False, False)]})
    yard = shapely.box(1, -5, 9, 5)
    parts = [g for g, _ in squares.apart([(yard, 0)], paving.ledges(w))]
    assert len(parts) == 2 and all(abs(g.distance(shapely.LineString(line)) - .4) < 1e-6 for g in parts)


def test_a_path_across_a_steep_hillside_stands_on_a_wall():
    path = road([(-80, -60), (-20, -60)], "pedestrian")
    w = town("IT", [path])
    w.data["near"]["building"] = [f for f in w.data["near"]["building"] if f.geom.centroid.x > 0 or f.geom.centroid.y > 0]
    x, z = np.broadcast_arrays(*w.grids[0].centres())
    w.ground[0] = np.where(z < -30, (-60 - z) * 1.0, -30).astype(np.float32)
    paving.lay(w)
    walls = w.data["embanked"]
    assert sum(shapely.LineString(q[0]).length for q in walls) > 45
    for line, top, foot, under, _, broad, _ in walls:
        t = line[-1] - line[0]
        assert t[0] > 0 and np.hypot(*t) > 3
        assert (line[:, 1] > -60).all() and (top - foot > .9).all() and not under and broad <= 2.8  # on the side that looks down
        assert abs(top).max() < .5
    out = float(np.median(np.concatenate([q[0][:, 1] for q in walls])))
    low, high = w.height(np.full(1, -50.), np.full(1, out + 1.2)), w.height(np.full(1, -50.), np.full(1, -60.))
    assert high - low > 1.2 and abs(high) < .3


def test_old_london_is_paved_with_york_stone_and_its_suburbs_with_slabs():
    at = lambda lat, lon: paving.habit(SimpleNamespace(place=dict(cc="GB"), frame=SimpleNamespace(lat=lat, lon=lon)))
    assert at(51.5128, -.1235).walk[0][0] == paving.STONE
    assert at(51.59, -.33) is paving.HABITS["GB"]
    assert paving.habit(SimpleNamespace(place=dict(cc="GB"))) is paving.HABITS["GB"]


def test_no_two_rows_of_slabs_cross_round_a_tight_corner():
    """A pavement broader than the corner's radius: every row ends where it meets the next."""
    w = town("US")
    w.data["near"]["building"] = [Feature(shapely.box(min(sx * 9.2, sx * 30), min(sz * 9.2, sz * 30), max(sx * 9.2, sx * 30), max(sz * 9.2, sz * 30)), {"id": f"{sx}{sz}"}) for sx in (1, -1) for sz in (1, -1)]
    paving.lay(w)
    crossed = 0
    for first, n, *_ in w.data["kerb_runs"]:
        k = w.data["kerbs"][first:first + n].astype(float)
        if n > 3 and k[:, 10].max() > .05:
            rows = shapely.linestrings(np.stack([k[:, :2], k[:, :2] + k[:, 2:4] * (k[:, 4:5] - .15)], 1))
            crossed += int(shapely.crosses(rows[:-1], rows[1:]).sum())
    assert len(w.data["kerbs"]) and not crossed


def test_a_wall_that_holds_nothing_up_is_none():
    line = np.array([[0., 5.], [12., 5.]])
    wall = lambda high: (line, np.full(2, high), np.zeros(2), False, False)
    flat = SimpleNamespace(data={"embanked": [wall(1.6)]}, height=lambda x, z: np.zeros(len(x)))
    paving._unheld(flat)
    assert flat.data["embanked"] == []
    bank = SimpleNamespace(data={"embanked": [wall(1.6)]}, height=lambda x, z: np.where(np.asarray(z) > 5, 1.6, 0.))
    paving._unheld(bank)
    assert len(bank.data["embanked"]) == 1


def test_the_ground_lies_under_every_tread():
    n = 81
    at, y = np.column_stack([np.linspace(0, 20, n), np.zeros(n)]), np.linspace(0, 5, n)
    faces = []
    M = SimpleNamespace(face=lambda pts, normal, kind, uv=None: faces.append((np.array(pts), normal)), box=lambda *a: None)
    stairs.flight(SimpleNamespace(tags=dict(run=(at, np.tile([0., 1.], (n, 1)), y), wide=2.6), seed=3), M, None, np.random.default_rng(0))
    treads = [p for p, m in faces if m[1] == 1 and np.ptp(p[:, 0]) > .1 and np.ptp(p[:, 2]) > 2]
    assert len(treads) > 20 and all((p[:, 1] >= np.interp(p[:, 0], at[:, 0], y) - 1e-6).all() for p in treads)


def test_who_points_at_a_street_means_the_street():
    """A path that crosses there, or a drive's mouth, may have its line nearer than the street's own middle."""
    from photocopy import touches
    w = town("US", [road([(10, 1.5), (10, 40)], "footway")])
    w.frame = SimpleNamespace(xz=lambda la, lo: (la, lo))
    touches._road(w, "10,2.5", {"road": "10,2.5", "surface": "bricks"})
    street, path = w.data["near"]["segment"][1], w.data["near"]["segment"][-1]
    assert street.props["road_surface"][0]["value"] == "bricks" and not path.props.get("road_surface")


def test_two_streets_of_stones_do_not_lie_one_through_the_other():
    """The broader's courses run on over the crossing, and the other's end beside them; nothing lies twice, and nothing is left bare."""
    w = town("US", [])
    for s in w.data["near"]["segment"][:4]:
        s.props["road_surface"] = [{"value": "paving_stones", "between": None}]
    paving.lay(w)
    flat = [rows(w, r) for r in w.data["kerb_runs"] if r[2] == paving.BLOCKS and rows(w, r)[:, 5].max() < .05]
    outline = [shapely.union_all([shapely.Polygon([q[k, :2], q[k + 1, :2], q[k + 1, :2] + q[k + 1, 2:4] * q[k + 1, 4], q[k, :2] + q[k, 2:4] * q[k, 4]]).buffer(0) for k in range(len(q) - 1)]) for q in flat]
    assert len(outline) >= 4
    assert sum(q.area for q in outline) - shapely.union_all(outline).area < 2
    assert shapely.box(-3, -3, 3, 3).difference(shapely.union_all(outline)).area < .3


def test_a_climbing_lane_never_comes_down_again():
    from photocopy.paving import _climbs
    y = np.array([0, 1, 2, 3.4, 2.8, 2.9, 4, 5.])
    got = _climbs(y)
    assert np.all(np.diff(got) >= -1e-9) and np.allclose(got[[0, 1, 2, 6, 7]], y[[0, 1, 2, 6, 7]]) and abs(got[3:6] - y[3:6].mean()).max() < 1e-6


def test_a_square_is_laid_true_and_keeps_its_slope_its_steps_and_its_quay():
    w = town("IT", [])
    w.data["near"]["land_use"] = [Feature(shapely.box(-100, 20, -30, 100), {"subtype": "pedestrian", "class": "pedestrian"})]
    x, z = w.grids[0].centres()
    lumps = .12 * np.sign(np.sin(x * 1.1) * np.sin(z * .9))
    true = x * .03 + 1.2 * (z > 60) - 5.0 * (z > 90)  # it leans, a terrace stands across it, and it ends over a harbor
    w.ground[0] = (true + lumps).astype(np.float32)
    paving._squares(w)
    left = np.abs(w.ground[0] - true)
    for inside in ((z > 24) & (z < 56), (z > 64) & (z < 86), (z > 94) & (z < 98)):
        assert left[inside & (x > -96) & (x < -34)].max() < .06
    lawn = (x > 20) & (z > 20)
    assert np.array_equal(w.ground[0][lawn], (true + lumps).astype(np.float32)[lawn])


def test_the_walk_along_a_quay_is_laid_true_up_to_its_brink():
    w = town("IT", [])
    w.data["near"]["land_use"] = [Feature(shapely.box(-100, 20, -30, 85.5), {"subtype": "pedestrian", "class": "pedestrian"})]  # the map stops a few metres short of the water
    x, z = w.grids[0].centres()
    lumps = .07 * np.sign(np.sin(x * 1.1) * np.sin(z * .9))  # a row of people along the rail
    true = x * .01 - 3.0 * (z > 90)
    w.ground[0] = (true + lumps).astype(np.float32)
    line = np.column_stack([np.linspace(-100, -30, 8), np.full(8, 91.5)])
    w.data["embanked"] = [(line, np.zeros(8), np.full(8, -3.0), (True, False))]
    paving._squares(w)
    walk = (x > -94) & (x < -36) & (z > 82) & (z < 90)
    assert np.abs(w.ground[0] - true)[walk].max() < .04
    assert w.ground[0][(x > -94) & (x < -36) & (z > 91) & (z < 94)].max() < -2.8


def test_a_kerb_that_ends_goes_into_the_ground():
    w = town("IT")
    w.data["near"]["building"] = [f for f in w.data["near"]["building"] if f.geom.centroid.x < 30]  # open land on one side, where there is no kerb
    paving.lay(w)
    k, ends = w.data["kerbs"], 0
    tree = spatial.cKDTree(k[:, :2])
    who = np.concatenate([np.full(r[1], i) for i, r in enumerate(w.data["kerb_runs"])])
    for i, (first, n, *_) in enumerate(w.data["kerb_runs"]):
        q = k[first:first + n]
        if q[:, 10].max() < .05 or math.dist(q[0, :2], q[-1, :2]) < .6:
            continue  # it goes all the way round
        for e in (0, -1):
            if all(who[j] == i for j in tree.query_ball_point(q[e, :2], .6)):
                ends += 1
                assert q[e, 5] < -.05
        half = np.minimum(q[:, 6] - q[0, 6], q[-1, 6] - q[:, 6])
        assert (q[half > 2.1, 5] > 0).all()
    assert ends


def test_a_street_brings_no_ground_up_to_what_a_place_tells_itself(monkeypatch):
    from photocopy import things
    from photocopy.raster import Grid
    from photocopy.sources.overture import Feature
    g = Grid(64., 128)
    x, _ = g.centres()
    street = Feature(shapely.LineString([(0, -50), (0, 50)]), {"class": "pedestrian", "subtype": "road", "id": "s"})
    base = Feature(shapely.box(9, -8, 20, 8), {"id": "b"})

    def after(told):
        w = SimpleNamespace(grids=[g], ground=[np.where(x > 7, -1.5, 0.).astype(np.float32)], data={"near": {"building": [base], "segment": [street]}})
        w.height = lambda px, pz: g.sample(w.ground[0], np.atleast_1d(px), np.atleast_1d(pz))
        monkeypatch.setattr(things, "grounds", lambda w: told)
        paving._grade(w, [(street, 3)])
        return float(w.height(8, 0)[0])
    assert after([]) > -1  # the foot of a front comes up to its street
    assert after([(base.geom.buffer(1), base.geom.centroid, False)]) < -1.2  # the base of a lost statue lies where it lies


def test_streets_that_cross_on_a_hill_lie_in_one_plane(monkeypatch):
    from photocopy import things
    from photocopy.raster import Grid
    from photocopy.sources.overture import Feature
    g = Grid(64., 256)
    x, z = g.centres()
    monkeypatch.setattr(things, "grounds", lambda w: [])
    for broad, narrow in ((12, 5), (7, 7)):
        ways = [Feature(shapely.LineString([(0, -55), (0, 55)]), {"class": "residential", "subtype": "road", "id": "a", "width": broad}),
                Feature(shapely.LineString([(-55, 0), (55, 0)]), {"class": "residential", "subtype": "road", "id": "b", "width": narrow})]
        w = SimpleNamespace(grids=[g], ground=[(.14 * x + .05 * z).astype(np.float32)], data={"near": {"building": [], "segment": ways}})
        w.height = lambda px, pz: g.sample(w.ground[0], np.atleast_1d(px), np.atleast_1d(pz))
        monkeypatch.setattr(paving.surface, "width_of", lambda s: s.props["width"])
        paving._grade(w, [(s, s.props["width"] / 2 + 3.2) for s in ways], mouths=True)
        along = np.arange(-30, 30.1, .5)
        for off in (0, narrow / 2):  # the narrow one climbs on across the broad one, in its middle and along its kerb
            assert np.abs(np.diff(w.height(along, np.full(len(along), off))) / .5 - .14).max() < .1
    # a lane that comes in from one side only is brought to its height over some metres
    ways[1] = Feature(shapely.LineString([(0, 0), (55, 0)]), {"class": "residential", "subtype": "road", "id": "b", "width": 5})
    ways[0].props["width"] = 12
    w.ground[0] = (.14 * x + .05 * z).astype(np.float32)
    paving._grade(w, [(s, s.props["width"] / 2 + 3.2) for s in ways], mouths=True)
    up = w.height(np.arange(0, 40.1, .5), np.zeros(81))
    assert np.diff(up).max() / .5 < .3 and np.diff(up).min() > 0


def test_a_village_has_no_sawn_slabs():
    w = town("AT")
    w.data["village"] = False
    city = paving.habit(w)
    w.data["village"] = True
    h = paving.habit(w)
    assert not {q[0] for q in h.walk} & {paving.SLABS, paving.STONE} or h.walk == city.walk
    assert {q[0] for q in h.foot} <= {paving.SETTS, paving.BLOCKS}


def test_bare_ground_that_no_house_stands_by_is_gravel():
    w = town()
    w.data.update(paved=(shapely.box(-90, -3, 90, 3), None), village=False)
    g = Grid(120, 240)
    lone, yard = shapely.box(90, 80, 104, 94), shapely.box(-18, 30, -12, 36)
    k = np.full((g.n, g.n), surface.PAVING, np.uint8)
    k, left = paving._loose(w, k, g, [lone, yard])
    x, z = g.centres()
    assert left == [yard] and (k[shapely.contains_xy(lone, x, z)] == surface.GRAVEL).all() and (k[shapely.contains_xy(yard, x, z)] == surface.PAVING).all()


def test_gravel_lies_up_to_the_pavement_with_a_row_of_stones_between():
    w = town()
    band = shapely.box(-40, 0, 40, 8)
    w.data.update(paved=[shapely.box(-90, -30, 90, -20), band], manners=[])
    g = Grid(60, 240)
    x, z = g.centres()
    k = np.full((g.n, g.n), surface.GRASS, np.uint8)
    k[(np.abs(x) < 40) & (z > 0) & (z < 30)] = surface.GRAVEL
    sliver = shapely.box(-40, 8, 40, 11)  # what the picture from space could not tell from either
    k[shapely.contains_xy(sliver, x, z)] = surface.PAVING
    k, left, lines = paving._to_the_edge(w, k, g, [sliver])
    assert not left and (k[shapely.contains_xy(sliver.buffer(-.3), x, z)] == surface.GRAVEL).all()
    line, = lines
    assert line.length > 76 and abs(line.centroid.y - 8 - squares.EDGE / 2) < .02


def test_a_town_has_one_stone_for_those_on_foot():
    w = town("FR", [road([(-45, 8), (-45, 80)], "pedestrian")])
    _, tint, h = paving._stone(w)
    assert len({tint(paving.STONE, x, z) for x in (-300, 0, 170) for z in (-90, 40, 210)}) == 1 and paving.town(w, h) in h.tint


def test_a_kerb_goes_round_a_bend_and_not_from_corner_to_corner():
    r, a = 9, np.radians(np.arange(0, 91, 15))
    bend = shapely.LineString([*np.stack([r * np.cos(a), r * np.sin(a)], 1), (-40, r)]).buffer(3, cap_style="flat")
    ring = paving._eased(bend).exterior
    p = shapely.get_coordinates(shapely.line_interpolate_point(ring, paving._bent(ring)))
    way = np.unwrap(np.arctan2(*np.diff(p, axis=0).T))
    turn = np.degrees(np.abs(np.diff(way)))
    round_ = (np.hypot(*p[1:-1].T) > 4) & (p[1:-1, 0] > .5) & (p[1:-1, 1] > 1)
    assert turn[round_].max() < 8 and np.median(turn[round_]) < 3
    assert abs(shapely.Polygon(ring).area - bend.area) < .01 * bend.area and (turn > 60).sum() >= 1  # what is a corner stays one


@pytest.mark.parametrize("nothing", [shapely.Polygon(), shapely.MultiPolygon(), shapely.GeometryCollection()])
def test_a_place_without_a_single_road_has_no_kerb_and_no_fault(nothing):
    assert paving._eased(nothing).is_empty


def test_a_way_of_other_stone_is_cut_out_of_the_square_it_crosses():
    w = SimpleNamespace(data={"grounds": [dict(geom=shapely.box(-3, -40, 3, 10), laid="stone", colour="#b9b4a8", along=None), dict(geom=shapely.box(50, 50, 60, 60), laid="sand", colour=None, along=None)]})
    square = shapely.box(-20, -20, 20, 20)
    out = paving._inlaid(w, [(square, paving.BLOCKS)])
    way = [g for g, k in out if k == paving.MAPPED["stone"]]
    assert len(way) == 1 and abs(way[0].area - 6 * 30) < 1e-6
    assert abs(sum(g.area for g, _ in out) - square.area) < 1e-6 and not any(g.overlaps(way[0]) for g, k in out if k == paving.BLOCKS)


def test_a_lawn_told_of_on_a_square_has_no_stone_over_it():
    square, lawn = shapely.box(0, 0, 40, 40), shapely.box(10, 10, 30, 30)
    laid = lambda what: paving._inlaid(SimpleNamespace(data={"grounds": [dict(geom=lawn, laid=what, colour=None, along=None)]}), [(square, paving.SETTS)])
    for what in ("grass", "dirt", "sand", "gravel"):
        assert [(round(g.area), k) for g, k in laid(what)] == [(1200, paving.SETTS)], what
    assert sorted((round(g.area), k) for g, k in laid("bricks")) == [(400, paving.BLOCKS), (1200, paving.SETTS)]


def test_a_highway_past_a_village_has_a_verge_and_no_slabs():
    w = town("CA", [road([(-100, -110), (100, -110)], "secondary")])
    g = Grid(120, 240)
    x, z = g.centres()
    w.data.update(paved=[shapely.box(-1, -1, 1, 1)], village=True)
    k = np.where(np.abs(z + 110) < 7, surface.PAVING, surface.GRASS).astype(np.uint8)
    assert (paving._bare(w, k, g)[(np.abs(z + 110) < 6) & (np.abs(x) < 100)] == surface.GRAVEL).all()
    w.data["village"] = False
    assert (paving._bare(w, k, g) == k).all()  # in a city it has its pavement, park or no park beside it


@pytest.mark.parametrize("cc,rc", [(c, None) for c in sorted(paving.HABITS)] + [(c[:2], c) for c in sorted(paving.PART)])
@pytest.mark.parametrize("small", [False, True])
def test_every_country_has_something_to_lay_a_square_with(cc, rc, small, monkeypatch):
    monkeypatch.setattr(paving, "_brick", lambda *_: False)  # the picture from the air shows no brick
    w = town(cc)
    w.place["rc"], w.data["village"] = rc, small
    pick, tint, _ = paving._stone(w, SimpleNamespace())
    kind = pick(shapely.box(0, 0, 9, 9))
    assert kind in paving.SKIN and len(tint(kind, 4, 4)) == 3


def test_an_old_town_is_paved_with_the_stones_that_lay_about():
    w = town("BR")
    assert paving.said_to_be("sett", paving.habit(w)) == paving.ROWS and paving.said_to_be("paving_stones", paving.habit(w)) == paving.BLOCKS
    streets = [s for s in w.data["near"]["segment"] if s.props.get("class") in paving.LANES]
    for s in streets[::2]:
        s.props["road_surface"] = [dict(value="unhewn_cobblestone", between=None)]
    h = paving.habit(w)
    assert h.setts == paving.COBBLES and h.shared == 1 and paving.said_to_be("cobblestone", h) == paving.COBBLES
    assert paving.said_to_be("sett", h) == paving.ROWS and paving.said_to_be("paving_stones", h) == paving.STONE  # what is hewn stays hewn, and what is flat, flat
    paving.lay(w)
    laid = {r[2] for r in w.data["kerb_runs"]}
    assert paving.COBBLES in laid and paving.laid_in(w)[paving.COBBLES] == "pave-cobbles"
    for s in streets:  # one such lane in a town of setts makes no cobbled town
        s.props["road_surface"] = [dict(value="unhewn_cobblestone" if s is streets[0] else "sett", between=None)]
    assert paving.habit(w).setts == paving.ROWS


def test_a_street_gets_the_mappers_own_word_for_its_stones(monkeypatch):
    from photocopy.sources import laid
    ids, which = laid._all()
    assert len(ids) > 800_000 and (np.diff(ids) > 0).all() and set(which) == {0, 1, 2}
    assert laid.word(77931708) == "unhewn_cobblestone" and laid.word(5) is None  # Rua da Matriz, Paraty
    monkeypatch.setattr(laid, "word", {1: "sett", 2: "unhewn_cobblestone", 4: "sett"}.get)

    def told(surface, *ways):
        p = dict(road_surface=[dict(value=v, between=b) for v, b in surface], sources=[dict(property="", record_id=f"w{i}@3", between=b) for i, b in ways])
        laid.tell(p)
        assert "sources" not in p
        return [(r["value"], r["between"], *(["sure"] if r.get("sure") else [])) for r in p["road_surface"]]
    assert told([("paving_stones", None)], (1, None)) == [("sett", None)] == told([("paving_stones", None)], (1, [0, .4]), (4, [.4, 1]))
    assert told([("unknown", None)], (2, None)) == [("unhewn_cobblestone", None)] and told([("unknown", None)], (3, None)) == [("unknown", None)]
    assert told([("paving_stones", None)], (3, None)) == [("paving_stones", None, "sure")] and told([("paving_stones", None)]) == [("paving_stones", None)]
    assert told([("paved", [0, .5]), ("paving_stones", [.5, 1])], (3, [0, .5]), (1, [.5, .8]), (3, [.8, 1])) == [("paved", [0, .5]), ("sett", [.5, .8]), ("paving_stones", [.8, 1], "sure")]


def test_drafts_know_the_same_field_stones():
    import re
    from pathlib import Path
    code = (Path(paving.__file__).parents[1] / "viewer/src/draft/roads-net.ts").read_text(encoding="utf-8")
    line = next(q for q in code.splitlines() if q.startswith("const BROWN"))
    named = {n: v for n, v in re.findall(r"(BROWN|PALE) = (\[[^]]+\])", line)}
    drafts = {k: tuple(map(float, named.get(v, v).strip("[]").split(","))) for k, v in re.findall(r"(\w+): (BROWN|PALE|\[[^]]+\])", line[line.index("= {"):line.index("}")])}
    assert drafts == paving.FIELD
    line = next(q for q in code.splitlines() if q.startswith("const SEEN"))
    assert [tuple(map(float, m)) for m in re.findall(r"\[(-?[\d.]+), (-?[\d.]+), ([\d.]+)\]", line)] == [q[:3] for q in paving.SEEN] and all(q[3] for q in paving.SEEN)


def test_a_street_laid_level_ends_at_its_wall():
    """Its height went on over the wall into the yard below, as a dune of flagstones, and the wall, which held nothing up any more, was taken away."""
    from photocopy.raster import Grid
    from photocopy.sources.overture import Feature
    g = Grid(64., 128)
    x, z = g.centres()
    street = Feature(shapely.LineString([(0, -50), (0, 50)]), {"class": "pedestrian", "subtype": "road", "id": "s"})

    def after(walls):
        w = SimpleNamespace(grids=[g], ground=[np.where(x > 4, -2.2, .12 * np.sin(z)).astype(np.float32)], data={"near": {"building": [], "segment": [street]}, "embanked": walls})
        w.height = lambda px, pz: g.sample(w.ground[0], np.atleast_1d(px), np.atleast_1d(pz))
        paving._grade(w, [(street, 5)])
        return w
    n = np.linspace(-50, 50, 11)
    w = after([(np.column_stack([np.full(11, 4.), n]), np.zeros(11), np.full(11, -2.2), False, False)])
    assert np.abs(w.height(np.full(40, 5.5), np.linspace(-40, 40, 40)) + 2.2).max() < .05  # the yard stays where it was
    assert np.ptp(w.height(np.full(40, 2.), np.linspace(-40, 40, 40))) < .1  # and the street is level up to its wall
    assert after([]).height(6, 0)[0] > -1.6  # without one it is a bank, and is laid smooth


def test_no_street_is_left_out():
    """One of stones, off by itself with no house beside it, was promised its stones, got none, and no tar either."""
    lone = road([(-110, 100), (-20, 105)], "service", road_surface=[{"value": "sett", "between": None}])
    w = town("PT", [lone])
    w.data["near"]["building"] = [f for f in w.data["near"]["building"] if f.geom.distance(lone.geom) > 32]
    paving.lay(w)
    P, I, _ = w.data["carriage"]
    tar = [t for t in shapely.polygons(P[I][:, :, :2].astype(float)) if t.area > 1e-6]
    laid = [shapely.Polygon(np.concatenate([q[:, :2], (q[:, :2] + q[:, 2:4] * q[:, 4:5])[::-1]])).buffer(0) for r in w.data["kerb_runs"] for q in [rows(w, r)]]
    stones = [q for q, r in zip(laid, w.data["kerb_runs"]) if r[2] in (paving.SETTS, paving.ROWS)]
    assert shapely.union_all(tar + laid).buffer(.1).intersection(lone.geom).length > .9 * lone.geom.length
    assert shapely.union_all(stones).intersection(lone.geom).length > .9 * lone.geom.length


def quayside(under=True, z=33.0):
    """A town whose first street runs along the wall of a quay that comes a metre and a half before the end of its tar."""
    w = town("FR", [road([(-100, 30), (100, 30)], "primary")] + ([road([(-100, 38), (100, 38)], "service")] if under else []))
    line = np.array([(100.0, z), (-100.0, z)])
    w.data["embanked"] = [(line, np.full(2, 0.0), np.full(2, -5.0), True, True)]
    return w


def test_a_street_ends_at_the_wall_of_its_quay():
    w = quayside()
    paving.lay(w)
    P, I, _ = w.data["carriage"]
    tar = shapely.union_all([t for t in shapely.polygons(P[I][:, :, :2].astype(float)) if t.area > 1e-6]).buffer(.01)
    assert tar.covers(shapely.LineString([(-60, 32.7), (-20, 32.7)]))
    assert not tar.intersects(shapely.LineString([(-60, 33.4), (-20, 33.4)]))  # what the map gives it too much, over the river
    assert tar.covers(shapely.LineString([(-60, 38), (-20, 38)]))  # the lane at the water's edge has its own


def test_no_trunk_stands_in_a_parks_walk():
    from photocopy import trees
    walk, side = road([(-40, 100), (40, 100)], "footway"), road([(-40, 110), (40, 110)], "footway", subclass="sidewalk")
    w = town("US", [walk, side])
    T = trees.off_road(np.array([[0, 100.4, 15, 4], [10, 104, 15, 4], [20, 110.2, 15, 4]], np.float32), np.ones(3, bool), paving.trodden(w))
    assert T[0, 3] == 4 and 1.3 < T[0, 1] - 100 < 1.8  # beside it now
    assert (T[1:, :2] == np.float32([[10, 104], [20, 110.2]])).all()  # a street's own tree has a pit in the pavement


def test_a_lane_laid_only_in_part_is_tarred_from_end_to_end():
    """Before the street it crosses houses stand close along it, and there it was laid from wall to wall; beyond there are none, and nothing at all was laid."""
    lane, over = road([(-110, 100), (110, 100)], "service"), road([(-70, 60), (-70, 118)])
    w = town("VE", [lane, over])
    w.data["near"]["building"] += [Feature(shapely.box(x, z, x + 6, z + 8), {"id": f"n{x}{z}"}) for x in range(-110, -76, 7) for z in (89, 103)]
    paving.lay(w)
    P, I, _ = w.data["carriage"]
    tar = [t for t in shapely.polygons(P[I][:, :, :2].astype(float)) if t.area > 1e-6]
    laid = [shapely.Polygon(np.concatenate([q[:, :2], (q[:, :2] + q[:, 2:4] * q[:, 4:5])[::-1]])).buffer(0) for r in w.data["kerb_runs"] for q in [rows(w, r)]]
    assert shapely.union_all(tar + laid).buffer(.1).intersection(lane.geom).length > .9 * lane.geom.length


def test_no_way_runs_on_the_bottom_of_a_river():
    """The map has a walk three metres out in the river, and a street that goes down into it: both end at the bank. A pier's walk stays, and so does a ford."""
    walk, street = road([(-80, 36), (-10, 36), (10, 44), (30, 44), (50, 36), (80, 36)], "footway"), road([(70, 0), (70, 100)])
    pier, ford = road([(-60, 36), (-60, 70)], "footway"), road([(-90, -60), (90, -60)], "track")
    w = town(extra=[walk, street, pier, ford])
    w.data["near"]["infrastructure"].append(Feature(shapely.LineString([(-60, 38), (-60, 70)]), {"class": "pier"}))
    x, z = w.grids[0].centres()
    x, z = np.meshgrid(x, z) if x.ndim == 1 else (x, z)
    river, brook = z > 40, abs(x - 20) < 2
    w.ground[0] = np.where(river, -4.0, np.where(brook & (z < -50), -.4, 0)).astype(np.float32)
    w.data["wet"] = {0: river | (brook & (z < -50))}
    w.data["water_level"] = [np.where(river, -1.0, 0).astype(np.float32)]
    paving.out_of_water(w)
    said = lambda c, at: [s.geom for s in w.data["near"]["segment"] if s.props["class"] == c and s.geom.distance(shapely.Point(at)) < .5]
    assert len(said("footway", (-80, 36))) == 1 and len(said("footway", (80, 36))) == 1 and not said("footway", (20, 44))
    assert said("residential", (70, 20)) and not said("residential", (70, 60))
    assert said("footway", (-60, 65)) and said("track", (20, -60))
    assert all(s.geom.length > 2 for s in w.data["near"]["segment"])


def test_the_stripes_of_two_crossings_do_not_lie_one_over_the_other():
    ways = [road([(-100, 100), (0, 100)], "secondary"), road([(0, 100), (100, 100)], "secondary"), road([(0, 100), (90, 58)], "secondary")]
    w = town("IT", ways)
    w.data["near"]["infrastructure"] = [Feature(shapely.Point(p), {"class": "crossing", "source_tags": {"crossing": "marked", "crossing:markings": "zebra"}.items()}) for p in ((17, 100), (18, 91.6))]
    paving.lay(w)
    p = w.data["paint"]
    bars = [shapely.LineString([r[:2], r[2:4]]).buffer(r[4] / 2, cap_style="flat") for r in p.astype(float) if r[4] > .4 and np.hypot(*(r[:2] - r[2:4])) > 2]
    assert len(bars) > 5
    assert max(a.intersection(b).area for i, a in enumerate(bars) for b in bars[:i]) < .05


def test_a_lane_of_stones_ends_at_the_wall_of_its_quay():
    w = quayside(under=False, z=33.0)
    w.data["near"]["segment"][-1] = road([(-100, 30), (100, 30)], "living_street", road_surface=[{"value": "sett", "between": None}])
    w.data["near"]["building"] += [Feature(shapely.box(x, 24, x + 8, 26.5), {"id": f"q{x}"}) for x in range(-90, -10, 9)]
    paving.lay(w)
    laid = [q for r in w.data["kerb_runs"] for q in [rows(w, r)] if np.abs(q[:, 1] - 30).min() < 6 and np.ptp(q[:, 0]) > 20]
    assert laid
    for q in laid:
        assert np.concatenate([q[:, 1], q[:, 1] + q[:, 3] * q[:, 4]]).max() < 33.1


def test_the_kerbs_draw_together_where_a_street_goes_on_narrower():
    """Kirkwood Avenue is 14 metres broad to a point and 9.3 from there: both its kerbs jumped sideways by two metres and a half."""
    wide = lambda points, m: road(points, "tertiary", width_rules=[{"value": m, "between": None}])
    two = [wide([(-60, 0), (0, 0)], 14.0), wide([(0, 0), (60, 0)], 9.0)]
    got = shapely.union_all([*(s.geom.buffer(surface.width_of(s) / 2, cap_style="flat") for s in two), paving.tapers(two)])
    half = [got.intersection(shapely.LineString([(x, 0), (x, 20)])).length for x in range(-10, 30)]
    assert half[0] == pytest.approx(7, abs=.05) and half[-1] == pytest.approx(4.5, abs=.05)
    assert min(np.diff(half)) > -.3  # and never more than a hand's length in a metre
    assert paving.tapers([*two, wide([(0, 0), (0, 60)], 9.0)]) is None and paving.tapers([two[0], wide([(0, 0), (0, 60)], 9.0)]) is None  # not at a crossing, nor round a corner


def test_two_streets_as_broad_as_each_other_meet_at_one_height_and_a_drive_gives_way():
    """Two that forked lay a metre and a quarter apart with a heap between them, for each gives way only to what is broader."""
    way = lambda z, y, half, kind: (np.column_stack([np.linspace(0, 60, 41), np.linspace(0, z, 41)]), np.tile([0., 1.], (41, 1)), np.full(41, y), half, kind)
    (a, b), _ = paving._crossings([way(6, 0., 4.5, "tertiary"), way(-6, 1.2, 4., "residential")])
    assert abs(a[0] - b[0]) < .1 and abs(a[0] - .6) < .15 and abs(a[-1]) < .01 and abs(b[-1] - 1.2) < .01
    assert np.abs(np.diff(a)).max() < .2
    assert paving._might(2.25, "service") < 3 - .8 < paving._might(3, "residential")  # it lifts none of the street's tar


def test_a_lane_that_goes_straight_on_from_a_bend_does_not_climb_with_the_street():
    """It was reckoned along the way the street has right in the bend, and so along the arm it doesn't touch: a hump two metres high (behind the Sample Gates)."""
    down, on = np.column_stack([np.zeros(27), np.linspace(39, 0, 27)]), np.column_stack([np.linspace(1.5, 39, 26), np.zeros(26)])
    p = np.concatenate([down, on])
    t = np.gradient(p, axis=0)
    t /= np.hypot(*t.T)[:, None]
    lane = np.column_stack([np.zeros(41), np.linspace(0, -60, 41)])
    (_, y), _ = paving._crossings([(p, np.column_stack([-t[:, 1], t[:, 0]]), np.maximum(0, np.arange(53) - 26) * .3, 3., "residential"), (lane, np.tile([1., 0.], (41, 1)), np.zeros(41), 1.4, "service")])
    assert np.abs(y).max() < .3


def test_a_lane_on_a_quay_does_not_sink_to_the_road_at_its_foot():
    """They part at one spot and run on side by side, the road down into a tunnel: the lane was held at the road's height for as long as it ran near (by the Eiffel Tower, five metres)."""
    x = np.linspace(0, 150, 101)
    side = np.tile([0., 1.], (101, 1))
    road_ = (np.column_stack([x, np.zeros(101)]), side, -np.clip((x - 20) * .06, 0, 5), 6., "primary")
    lane = (np.column_stack([x, np.minimum(9, x * .3)]), side, np.zeros(101), 3., "unclassified")
    (down, y), _ = paving._crossings([road_, lane])
    assert down.min() < -4.9 and np.abs(y).max() < .8 and np.abs(y[x > 60]).max() < .05
    over = (np.column_stack([np.full(41, 75.), np.linspace(-30, 30, 41)]), np.tile([1., 0.], (41, 1)), np.full(41, 5.), 3., "residential")
    assert np.abs(paving._crossings([road_, over])[0][1] - 5).max() < .01  # nor does one that crosses high over it come down


def test_a_few_paces_of_a_path_in_the_middle_of_a_paved_floor_are_that_floor():
    g = Grid(32, 128)
    x, z = g.centres()
    k = np.where(z < 0, surface.COBBLE, surface.GRASS).astype(np.uint8)
    lone, green, long_ = shapely.box(-1, -12, 1, -7), shapely.box(-1, 7, 1, 12), shapely.box(-30, -20, 30, -18)
    P = np.array([[*q, .02] for b in (lone, green, long_) for q in list(b.exterior.coords)[:4]], np.float32)
    tri = np.array([[a, a + 1, a + 2] for a in (0, 4, 8)] + [[a, a + 2, a + 3] for a in (0, 4, 8)], np.uint32)
    w = SimpleNamespace(data={"walks": [lone, green, long_], "paved": [shapely.Polygon(), lone, green, long_], "squares": (P, tri.ravel())})
    paving._one_floor(w, k, g)
    assert w.data["walks"] == [green, long_] and len(w.data["paved"]) == 3
    left = w.data["squares"][1]
    assert left.ndim == 1 and left.reshape(-1, 3).min() == 4 and len(left) == 12


def test_cells_within_reach_of_points():
    """The same cells as circles round the points, and at the most a cell more; a point outside the map reaches in."""
    from photocopy import paving
    from photocopy.raster import Grid
    g, r = Grid(60, 120, 10, -20), np.random.default_rng(2)
    at = np.column_stack([r.uniform(-60, 80, 40), r.uniform(-90, 50, 40)])
    far = r.choice([3.0, 7.2, 11.5], 40)
    got = paving._within(g, at, far)
    x, z = g.centres()
    least = (np.hypot(x[..., None] - at[:, 0], z[..., None] - at[:, 1]) - far).min(-1)
    assert got[least <= 0].all() and not got[least > 2.5].any() and got.shape == (120, 120)


def test_a_street_of_two_kinds_of_stone_has_what_most_of_it_has():
    s = SimpleNamespace(props={"road_surface": [{"value": "paving_stones", "between": [0, .33]}, {"value": "sett", "between": [.33, None]}]})
    assert paving._share(s, "sett") == pytest.approx(.67) and paving._share(s, "paving_stones") == pytest.approx(.33)
    assert paving._share(SimpleNamespace(props={"road_surface": [{"value": "sett", "between": None}]}), "sett") == 1


def test_a_corner_beside_a_hairpin_is_rounded_whole_or_not_at_all():
    """Where the circle about a meeting of streets ended halfway along the rounded corner, the kerb had a notch a foot deep (Lombard Street)."""
    bend = shapely.LineString([(0, 0), (-9, -2), (-14, -9), (-24, -9)]).buffer(2.9)
    area = bend.union(shapely.LineString([(0, -40), (0, 40)]).buffer(5.5))
    full = area.union(paving.rounded(area, [((0, 0), 12.6)])).buffer(.05).simplify(.012)
    c = np.asarray(shapely.segmentize(full.exterior, .4).coords)[:-1]
    to, by = np.roll(c, -1, 0) - c, c - np.roll(c, 1, 0)
    turn = np.degrees(np.abs(np.arctan2(by[:, 0] * to[:, 1] - by[:, 1] * to[:, 0], (by * to).sum(1))))
    assert turn[np.abs(c).max(1) < 20].max() < 60
    assert full.symmetric_difference(area).area < 60 and not paving.rounded(area, [((200, 0), 12.6)]).area
