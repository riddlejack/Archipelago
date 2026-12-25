"""What still stands of the oldest: pyramids, the tombs round them, the Sphinx and the temples of the Greeks."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import hellas, kit, necropolis, pyramid, things
from photocopy.raster import Grid
from photocopy.sources.overture import Feature

PARTS = [
    {"is": "pyramid", "size": [102, 104], "tall": 65, "now": 61, "gash": {"side": "back", "wide": 7, "tall": 26}, "casing": [{"from": 0, "to": 8}]},
    {"is": "pyramid", "size": [31, 31], "tall": 24, "now": 16, "steps": 4, "rubble": 1},
    {"is": "sphinx", "tall": 20.2},
    {"is": "mastaba", "size": [40, 20], "tall": 5},
    {"is": "peristyle", "size": [30.88, 69.5], "columns": [8, 17], "wide": 1.905, "tall": 10.43},
    {"is": "peristyle", "size": [14, 32], "columns": [6, 13], "wide": 1.02, "tall": 5.7, "stands": {"left": "WWW6300000WWW"}, "load": {"left": "321000000123"}, "gable": {"front": [.2, .1]}},
    {"is": "colonnade", "from": [0, 0], "to": [20, 0], "columns": 6, "wide": 1.6, "tall": 10, "stands": "W6420W"},
    {"is": "oldwall", "from": [0, 0], "to": [30, 0], "thick": 1.2, "tops": [12, 6, 0, 0, 3]},
    {"is": "theatre", "inner": 9.6, "rows": 32, "rise": .43, "deep": .78, "wedges": [5, 10], "walk": 19, "wall": 1.6},
    {"is": "theatre", "inner": 10.4, "rows": 26, "sweep": 200, "ruined": .6},
    {"is": "altar", "rings": [[30, 2], [24, 2]], "stairs": [[0, 6], [90, 5]]},
    {"is": "roundhall", "wide": 24.5, "tall": 5, "roofs": [[14.6, 7, 10.35, 9.1], [12.45, 14.2, 6.9, 16], [9.25, 20.8, 1.15, 27.1]], "sign": [2.6, 3.9]},
]


def made(*parts):
    k = things.make(things.check([dict({"of": "weathered", "colour": "#c2a57e"}, **p) for p in parts]))
    return k, np.asarray(k.P, float), np.asarray(k.N, float), np.asarray(k.T, int)[:, :3]


@pytest.mark.parametrize("part", PARTS, ids=lambda p: p["is"])
def test_it_faces_out_and_costs_no_more_than_a_thing_may(part):
    k, P, N, T = made(part)
    c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((c * N[T[:, 0]]).sum(1) > -1e-6).mean() > .985
    assert 8 <= len(T) < things.most([part]) and np.isfinite(P).all() and np.isfinite(N).all()
    assert np.array_equal(P, made(part)[1])  # the same ruin each time


def test_a_pyramid_tells_the_page_its_courses_and_ends_where_it_does_today():
    k, P, _, _ = made(PARTS[0])
    assert 58 < P[:, 1].max() < 62 and abs(np.ptp(P[P[:, 1] < 1][:, 0]) - 102) < 24  # (stones that fell lie farther out)
    F = np.asarray(k.F)
    assert F.max() <= pyramid.CODE and np.unique(np.floor(pyramid.CODE - F[F > pyramid.CODE - 290])).size > 60


def test_a_column_that_is_told_gone_is_gone_and_a_stump_is_as_high_as_told():
    _, P, _, _ = made(PARTS[6])
    high = lambda x: max((q[1] for q in P if abs(q[0] - x) < 1.2 and q[1] < 9.2), default=0)  # (under what the columns carry)
    assert high(16) == 0 and 4.5 < high(4) < 6.6 and 1 < high(12) < 2.9
    whole = made({"is": "colonnade", "from": [0, 0], "to": [20, 0], "columns": 6, "wide": 1.6, "tall": 10, "beam": 0})[1]
    assert abs(whole[:, 1].max() - 10) < .1


def test_a_wall_comes_down_as_told():
    _, P, _, _ = made(PARTS[7])
    top = lambda a, b: P[(P[:, 0] >= a) & (P[:, 0] <= b)][:, 1].max(initial=0)
    assert 11 < top(0, 2) < 13 and top(17, 20) == 0 and 2 < top(27, 30) < 4


def world(cc="EG", **more):
    class W:
        place = {"cc": cc}
        grids = [Grid(128, 256), Grid(1024, 256)]
        frame = type("F", (), {"xz": staticmethod(lambda lat, lon: (lon, lat))})
        said = []

        def note(self, *a, **k):
            self.said = [*self.said, a[0]]
    w = W()
    hill = 40 * np.exp(-(np.hypot(*w.grids[0].centres()) / 60) ** 2)
    w.ground = [hill.astype(np.float32), np.zeros((256, 256), np.float32)]
    w.height = lambda x, z: w.ground[0][tuple(np.clip(np.rint(np.asarray(q) + 127.5).astype(int), 0, 255) for q in (np.atleast_1d(z), np.atleast_1d(x)))]
    w.data = {"near": {"building": [
        Feature(shapely.box(-50, -50, 50, 50), {"id": "p", "names": {"primary": "Pyramid of Somebody"}}),
        Feature(shapely.box(80, -20, 95, 10), {"id": "t"}),
        Feature(shapely.box(80, 40, 120, 60), {"id": "temple", "class": "temple"}),
        Feature(shapely.box(-120, 90, -100, 110), {"id": "h", "class": "house"})]}}
    return w


def test_the_tombs_beside_a_pyramid_are_stone_and_houses_stay_houses():
    w = world()
    old = [w.data["near"]["building"][1]]
    assert necropolis.take(w, "EG", old) == []
    assert [q["kind"] for q in w.data["tombs"]] == ["pyramid", "temple", "tomb"]
    assert [f.props["id"] for f in w.data["near"]["building"]] == ["h"] and "tombs and temples" in w.said
    out = kit.Kit()
    assert necropolis.stand(w, out) == 3 and set(out.S) == {kit.LICHEN}
    w = world("PE")
    assert necropolis.take(w, "PE", old) == old and "tombs" not in w.data


def test_the_hill_that_the_survey_made_of_a_pyramid_is_taken_from_under_it():
    w = world()
    necropolis.take(w, "EG", [])
    before = float(w.height(0, 0)[0])
    necropolis.level(w)
    at = w.height(np.array([0, 40, -40]), np.array([0, 40, 40]))
    assert before > 35 and np.ptp(at) < .5 and at.max() < 12


def test_a_greek_temple_has_its_grooved_slab_at_the_very_corner():
    S = hellas.Stones("#cbbd9f", 1, 0, 0)
    seen = []
    real = hellas._grooved
    hellas._grooved = lambda S, o, a, b, u, w, *r: seen.append(round(u, 2))
    try:
        hellas._row(S, [0, 3.7, 8, 11.7], (0, 0), (1, 0), (0, 1), 0, 1.9, 10, None, "222", 3.3, (.9, .9))
    finally:
        hellas._grooved = real
    assert len(seen) == 7 and min(seen) - .444 * 1.9 / 2 == pytest.approx(-.9, abs=.01) and max(seen) + .444 * 1.9 / 2 == pytest.approx(12.6, abs=.01)


def _field(stones):
    """A flat field with stones drawn into the map."""
    g = Grid(128, 1.0)
    land = [SimpleNamespace(geom=q, name=None, props={"class": "stone", "source_tags": {"historic": "stone"}}) for q in stones]
    return SimpleNamespace(data={"near": {"land": land}}, grids=[g], height=lambda x, z: np.zeros(np.shape(np.atleast_1d(x))), note=lambda *a, **k: None, place={})


def test_standing_stones_rise_from_their_own_outlines(monkeypatch):
    from photocopy import standing
    one, pair = shapely.box(-1, -.6, 1, .6), shapely.box(8, -1, 13.5, 1.2)
    w = _field([one, pair])
    monkeypatch.setattr(standing, "told", lambda w: [(0, 0, 4.1, 0, 0., None), (10.5, 0, 6.5, 2, 1., None)])
    monkeypatch.setattr(things, "in_the_way", lambda *a: [])
    M = kit.Kit()
    assert standing.stand(w, M) == 2
    P = np.array(M.P)
    mine = P[P[:, 0] < 4]
    assert 3.9 < mine[:, 1].max() < 4.6 and abs(mine[:, 0]).max() < 1.4
    trilithon = P[P[:, 0] > 4]
    assert 6.2 < trilithon[:, 1].max() < 6.9
    between = trilithon[(abs(trilithon[:, 0] - 10.75) < .1)]
    assert between[:, 1].min() > 5.2  # light falls through under the lintel, though the two stand close


def test_a_stone_is_closed_faces_outward_and_stands_in_the_ground(monkeypatch):
    from photocopy import standing
    monkeypatch.setattr(things, "in_the_way", lambda *a: [])
    M = kit.Kit()
    standing.stand(_field([shapely.box(9, -4.8, 11, -3.2)]), M)
    P, T, N = np.array(M.P), np.array(M.T), np.array(M.N)
    face = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    out = P[T].mean(1) - [10, 0, -4]
    out[:, 1] = 0
    side = (np.abs(face[:, 1]) < .5 * np.linalg.norm(face, axis=1)) & (P[T].mean(1)[:, 1] < .8 * P[:, 1].max())  # (the top is dented)
    assert ((face * out).sum(1)[side] > 0).mean() > .97 and ((N[T[:, 0]] * out).sum(1)[side] > 0).mean() > .95
    assert P[:, 1].min() < -.25 and 2 < P[:, 1].max() < 4.6 and np.hypot(*(P[:, [0, 2]] - [10, -4]).T).max() < 1.8


def test_a_stone_nobody_told_of_says_it_is_a_guess():
    from photocopy import standing
    w = _field([shapely.box(-.5, -.4, .5, .4)])
    q, = standing.found(w)
    assert q["how"] == "guessed" and 1 < q["tall"] < 2.5


def test_a_maiden_carries_her_slab_at_the_height_she_is_told():
    M = things.make(things.check([{"is": "caryatid", "of": "weathered", "colour": "#cbbd9f", "tall": 2.31, "at": [1, 2, 3]}]))
    P = np.array(M.P)
    assert abs(P[:, 1].max() - 4.31) < .03 and abs(P[:, 1].min() - 2) < .03
    assert abs(P[:, [0, 2]].mean(0) - [1, 3]).max() < .1


def test_a_theatre_opens_to_its_front_and_has_a_way_through_it():
    M, P, N, T = made({"is": "theatre", "inner": 10, "rows": 20, "rise": .4, "deep": .8, "walk": 10})
    assert P[:, 2].max() < 10.2 and P[:, 2].min() < -26 and abs(P[:, 1].max() - 20 * .4 - 1.2 * .4) < .1
    seats = N[T[:, 0]][:, 1] > .9
    assert seats.mean() > .3 and (P[T[seats]].mean(1)[:, 1] >= 0).all()


def _wall():
    """A ridge with a wall along it, a tower on the wall, and a farmhouse some way off."""
    grid = Grid(256, 256)
    x, z = grid.centres()
    hill = 30 * np.exp(-(z / 60) ** 2) + .1 * x
    line = Feature(shapely.LineString([(-240, 0), (240, 0)]), {"class": "city_wall", "names": {"primary": "慕田峪长城"}})
    tower = Feature(shapely.box(-5, -5, 5, 5), {"class": "defensive"})
    w = SimpleNamespace(grids=[grid, grid], ground=[hill.copy(), hill.copy()], place={"cc": "CN"}, data={"near": {"infrastructure": [line, tower], "building": [Feature(shapely.box(40, 90, 50, 98), {})], "segment": []}}, note=lambda *a, **k: None)
    w.height = lambda a, b: grid.sample(w.ground[0], np.atleast_1d(a), np.atleast_1d(b))
    return w


def test_the_great_wall_follows_its_ridge_and_one_can_walk_on_it():
    from photocopy import greatwall
    w = _wall()
    greatwall.take(w)
    assert not w.data["near"]["infrastructure"] and len(w.data["near"]["building"]) == 1
    before = w.height([-100, 100], [0, 0])
    M = kit.Kit()
    assert greatwall.stand(w, M) == 1
    greatwall.raised(w)
    up = w.height([-100, 100], [0, 0]) - before
    assert (up > 5).all() and (up < 8).all()
    assert abs(w.height(0, 12)[0] - _wall().height(0, 12)[0]) < .01  # and beside it the hill is as it was
    P, T, N = np.array(M.P), np.array(M.T), np.array(M.N)
    assert P[:, 1].max() > w.height(0, 0)[0] + 6  # the tower
    face = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((face * N[T[:, 0]]).sum(1) > -1e-6).all()


def test_who_types_in_a_spot_by_the_great_wall_stands_on_it():
    from photocopy import greatwall
    w = _wall()
    height = w.height
    w.height = lambda x, z, what="ground": height(x, z)
    assert greatwall.views(w, 380) == []
    greatwall.take(w)
    greatwall.raised(w)
    v, x, z, yaw, up, _, name = greatwall.views(w, 380)[0]
    assert v > 5 and abs(z) < 1.5 and min(abs(yaw - 90), abs(yaw - 270)) <= 25 and name == "The Great Wall"


def test_the_great_wall_stands_where_only_its_way_is_mapped():
    from photocopy import greatwall
    w = _wall()
    (line,) = [f.geom for f in w.data["near"]["infrastructure"] if f.props["class"] == "city_wall"]
    w.data["near"]["infrastructure"] = []
    w.data["near"]["segment"] = [Feature(line, {"id": "s", "class": "steps", "names": {"primary": "长城"}}),
                                 Feature(shapely.LineString([(-90, 70), (90, 70)]), {"id": "p", "class": "path", "names": {"primary": "长城墙外小道"}})]
    greatwall.take(w)
    assert [round(q.length) for q in w.data["great_wall"]["lines"]] == [round(line.length)]
    assert [f.props["id"] for f in w.data["near"]["segment"]] == ["p"]


def test_a_wall_called_great_elsewhere_is_left_alone():
    from photocopy import greatwall
    w = _wall()
    w.place["cc"] = "GB"
    greatwall.take(w)
    assert len(w.data["near"]["infrastructure"]) == 2 and greatwall.stand(w, kit.Kit()) == 0


def test_a_gorge_told_as_cliff_joins_the_cliffs():
    from types import SimpleNamespace
    from photocopy import cliffs, livingrock, things
    from photocopy.geo import Frame
    from photocopy.raster import Grid
    gorge = {"is": "slot", "of": "cliff", "colour": "#a5674c", "line": [[-20, 0], [0, 2], [20, 0]], "wide": 6, "tall": 30}
    w = SimpleNamespace(frame=Frame(30.3222, 35.4517), grids=[Grid(256, 1024, 0, 0)], height=lambda x, z: np.zeros(np.shape(np.atleast_1d(x))),
                        data={"touches": [{"thing": "a cleft", "at": "30.3222,35.4517", "parts": [gorge]}]})
    assert not livingrock.tiles(w, cliffs.Rock(5, .35), np.array([.35, .18, .12]), lambda x, z: np.full(len(x), .3))  # (never among what is cut in blocks)
    got = livingrock.tiles(w, cliffs.Rock(5, .35), np.array([.35, .18, .12]), lambda x, z: np.full(len(x), .3), worn=True)
    P, N = (np.vstack([q[k] for q in got]) for k in (0, 1))
    assert w.data["livingrock"] == sum(len(q[4]) for q in got) > 4000
    assert all(q[4].max() == len(q[0]) - 1 for q in got)
    middle = np.abs(P[:, 0]) < 12
    assert np.abs(P[middle, 2] - 1.5).min() > .9  # one can walk through
    assert (np.sign(N[middle, 2]) == -np.sign(P[middle, 2] - 1.5)).mean() > .8  # its walls look at each other
    # and the rest of the things does not draw it again
    assert livingrock.its(gorge) and not livingrock.its({**gorge, "of": "stone"})
    assert len(things.make([gorge]).T) > 1000  # by itself it can still be looked at


def test_a_board_takes_only_characters_it_can_write():
    from photocopy import heaven
    from photocopy.earth import No
    assert heaven._known("祈年殿") == "祈年殿"
    for bad in ("", "SALE", "祈年殿" * 3, 7):
        with pytest.raises(No):
            heaven._known(bad)


def test_a_path_takes_the_colour_told_for_its_stones():
    from photocopy import touches
    way = Feature(shapely.LineString([(0, 0), (30, 0)]), {"subtype": "road", "class": "footway"})
    w = SimpleNamespace(data={"near": {"segment": [way]}})
    touches._at, was = (lambda w, at: (10.0, 1.0)), touches._at
    try:
        touches._road(w, "1,1", {"surface": "stones", "colour": "#bfab8a"})
    finally:
        touches._at = was
    (one,) = w.data["grounds"]
    assert one["laid"] == "stone" and one["colour"] == "#bfab8a" and one["geom"].contains(shapely.Point(15, .5))


def test_a_field_of_stone_rows_gets_its_rows_and_one_stands_among_them():
    from photocopy import megaliths, standing
    w = world("FR")
    w.data["near"] = {"land_use": [Feature(shapely.box(-90, -45, 90, 45), {"id": "k", "class": "grass", "names": {"primary": "Alignements de Kermario"}, "source_tags": {"archaeological_site": "megalith", "historic": "archaeological_site"}})]}
    stones = standing.found(w)
    assert 200 < len(stones) < 400 and {q["how"] for q in stones} == {"invented"}
    z = np.array([q["poly"].centroid.y for q in stones])
    assert np.ptp(z) > 60
    M = kit.Kit()
    assert standing.stand(w, M) == len(stones) and len(M.T) < 90_000 and "rows of stones" in w.said
    (v, x, z, yaw, *_), = megaliths.views(w, 380)
    assert v > 5 and min(abs(yaw - 90), abs(yaw - 270)) < 12


def test_a_lawn_named_like_nothing_old_gets_no_stones():
    from photocopy import megaliths
    w = world("FR")
    w.data["near"] = {"land_use": [Feature(shapely.box(-90, -45, 90, 45), {"id": "k", "class": "grass", "names": {"primary": "Rue des Alignements"}, "source_tags": {"landuse": "grass"}})]}
    assert megaliths.find(w) == [] and megaliths.views(w, 380) == []


def _maya():
    """A square of an old city: a steep temple whose height is known on its east side, a mound on its west, a church with the same word in its name and a house."""
    w = world("GT")
    w.frame.lat, w.frame.lon, w.when = 17.2, -89.6, __import__("datetime").datetime(2025, 3, 20, 20, tzinfo=__import__("datetime").timezone.utc)
    w.ground[0][:] = 0
    height = w.height
    w.height = lambda x, z, what="ground": height(x, z)
    w.data["near"] = {"building": [
        Feature(shapely.box(40, -20, 80, 20), {"id": "jaguar", "height": 47.0, "names": {"primary": "Templo del Gran Jaguar", "common": [("en", "Temple of the Great Jaguar")]}}),
        Feature(shapely.box(-90, -15, -60, 15), {"id": "mound"}),
        Feature(shapely.box(-90, 60, -60, 80), {"id": "church", "class": "church", "names": {"primary": "Templo de San Juan"}}),
        Feature(shapely.box(90, 90, 100, 100), {"id": "h", "class": "house"})]}
    return w, [w.data["near"]["building"][1]]


def test_a_temple_of_the_maya_is_a_stepped_pyramid_whose_stairs_come_down_to_the_square():
    from photocopy import teocalli
    w, old = _maya()
    palace = Feature(shapely.box(0, 70, 60, 110).difference(shapely.box(10, 80, 50, 111)), {"id": "palace", "names": {"primary": "Palacio"}})
    w.data["near"]["building"].append(palace)
    assert teocalli.take(w, "GT", old) == [palace]  # its walls stand, and it has no roof
    w.data["near"]["building"].remove(palace)
    assert [f.props["id"] for f in w.data["near"]["building"]] == ["church", "h"] and "stepped pyramids" in w.said
    assert [q["kind"] for q in w.data["tombs"]] == ["teocalli", "stage"] and necropolis.dug(w) == []
    parts, turn, middle = teocalli.told(w, w.data["tombs"][0])
    M = things.moved(things.make(things.check(parts)), turn, (middle[0], 0, middle[1]))
    P = np.asarray(M.P)
    assert abs(P[:, 1].max() - 47) < .5 and 25 < parts[0]["tall"] < 35  # up to the comb on its roof
    court, = teocalli.courts(w)
    assert court.contains(shapely.Point(20, 0)) and not court.intersects(shapely.box(42, -18, 80, 18))
    assert P[:, 0].min() < 39.5 and P[:, 0].max() < 80.5  # the stairs stand out to the west
    out = kit.Kit()
    assert necropolis.stand(w, out) == 2
    (v, x, z, yaw, *_, name), = necropolis.views(w, 380)
    assert v > 5 and x < 30 and name == "Temple of the Great Jaguar"


def test_a_temple_in_peru_or_in_a_living_town_is_left_to_the_houses():
    from photocopy import teocalli
    w, old = _maya()
    assert teocalli.take(w, "PE", old) == old and "tombs" not in w.data
    assert teocalli.take(w, "GT", []) == [] and "tombs" not in w.data


def test_the_map_s_own_terraces_are_the_pyramid_s():
    from photocopy import teocalli
    w, _ = _maya()
    ring = lambda a, b, h: Feature(shapely.box(-a, -a, a, a).difference(shapely.box(-b, -b, b, b)), {"height": h})
    w.data["near"] = {"building": [Feature(shapely.box(-120, -100, 100, 100), {"id": "sun", "names": {"primary": "Pirámide del Sol"}})],
                      "building_part": [ring(100, 70, 16.0), ring(70, 40, 32.0), Feature(shapely.box(-40, -40, 40, 40), {"height": 48.0}), Feature(shapely.box(-119, -10, -101, 10), {"height": 8.0})]}
    teocalli.take(w, "MX", [])
    parts, turn, middle = teocalli.told(w, w.data["tombs"][0])
    assert parts[0]["tiers"] == 2 and parts[0]["tall"] == 48 and np.allclose(parts[0]["size"], 200, atol=1) and np.allclose(middle, 0, atol=1) and len(parts) == 2
    assert w.data["near"]["building_part"] == []


def test_the_first_pyramid_rises_in_six_steps_and_is_looked_at_whole():
    w, _ = _maya()
    w.place = {"cc": "EG"}
    w.data["near"] = {"building": [Feature(shapely.box(-50, -40, 50, 40), {"id": "z", "names": {"primary": "هرم زوسر المدرج", "common": [("en", "Pyramid of Djoser")]}})]}
    necropolis.take(w, "EG", [])
    (v, x, z, yaw, up, _, name), = necropolis.views(w, 380)
    assert v > 5 and max(abs(x), abs(z)) > 60 and name == "Pyramid of Djoser" and 5 < up < 20
    out = kit.Kit()
    necropolis.stand(w, out)
    P = np.asarray(out.P)
    wide = lambda a, b: np.abs(P[(P[:, 1] > a) & (P[:, 1] < b)][:, 2]).max()
    assert abs(wide(4.5, 6) - wide(6, 7.5)) < .5 and wide(4.5, 6) - wide(10, 14) > 3  # upright for a bench's height, then drawn in


def test_a_front_too_rich_for_its_leaves_keeps_its_round_shafts():
    row = [{"is": "column", "order": "corinthian", "wide": 1.0, "tall": 9, "at": [i * 3 - 150, 0, 0]} for i in range(100)]
    k, P, _, T = made(*row)
    one, near = made(row[0])[1], np.hypot(P[:, 0] - row[0]["at"][0], P[:, 2]) < 1.2
    shaft = lambda Q, x: len({(round(a, 3), round(b, 3)) for a, h, b in Q if 2.5 < h < 5 and abs(a - x) < 1})
    assert len(T) < things.PIECES < 100 * len(made(row[0])[3]) and shaft(P[near], -150) == shaft(one, -150) > 8


def test_a_stone_traced_with_its_shadow_is_no_broader_than_such_stones_are():
    from photocopy import standing
    fat = shapely.box(0, 0, 4.2, 2.6)
    q = standing._slim(dict(poly=fat, tall=6.7, n=0, thick=0., how="told"))
    a, b = q.bounds[2] - q.bounds[0], q.bounds[3] - q.bounds[1]
    assert 2.2 < a < 2.8 and 1.1 <= b < 1.8 and q.centroid.distance(fat.centroid) < 1e-6
    assert standing._slim(dict(poly=fat, tall=1.2, n=0, thick=0., how="told")) is fat  # a fallen one, or a stump, lies as it is drawn


def test_a_lintel_lies_flat_on_level_heads(monkeypatch):
    from photocopy import standing
    w = _field([shapely.Polygon([(8, -1), (10.7, -.7), (13.5, -1.1), (13.4, 1.2), (10.8, 1.0), (8.1, 1.3)])])
    monkeypatch.setattr(standing, "told", lambda w: [(10.7, 0, 6.5, 2, 1., None)])
    monkeypatch.setattr(things, "in_the_way", lambda *a: [])
    M = kit.Kit()
    assert standing.stand(w, M) == 1
    y, dark = np.array(M.P)[:, 1], np.array([int(c[1:3], 16) for c in M.C])
    assert not ((y > 5.49) & (y < 5.4999)).any() and (abs(y - 5.488) < 1e-6).sum() > 20 and (abs(y - 5.5) < 1e-6).sum() > 20  # a joint as thin as a finger, and nothing hangs through it
    assert dark[(y > 4.6) & (y < 5.4)].mean() < .85 * dark[(y > .3) & (y < 2)].mean()  # the crown is dark, the foot is pale


def test_the_ramp_of_an_altar_is_carved_and_every_flight_has_a_dragon_of_its_own():
    k, P, N, T = made({"is": "altar", "rings": [[30, 2], [24, 2]], "stairs": [[0, 6]]})
    ramp = (abs(P[:, 0]) < .8) & (abs(N[:, 0]) > .15) & (N[:, 1] > .2)  # nothing else in the middle of a flight leans to one side
    lower, upper = ramp & (P[:, 1] < 1.8), ramp & (P[:, 1] > 2.2)
    assert lower.sum() > 200 and upper.sum() > 200
    assert np.unique(np.array(k.C)[lower]).size > 5  # its hollows hold dust
    a, b = (np.histogram2d(P[m][:, 0], P[m][:, 1] % 2, bins=12, weights=N[m][:, 0])[0] for m in (lower, upper))
    assert abs(np.corrcoef(a.ravel(), b.ravel())[0, 1]) < .6


def test_the_terraces_of_teotihuacan_are_boulders_in_frames_of_slabs():
    step = {"is": "teocalli", "of": "lavastone", "colour": "#968878", "stones": .34, "size": [26, 20], "tall": 4, "top": [22, 16], "tiers": 2, "batter": .25, "stairs": {"sides": ["left"], "wide": 6}}
    k, P, _, _ = made({**step, "steps": "framed"})
    S, F, G = np.asarray(k.S), np.asarray(k.F), np.asarray(k.G)
    assert set(S) == {kit.RUBBLE, kit.STONE} and set(F[S == kit.RUBBLE]) <= {things.FIELDS["lavastone"], things.FIELDS["lavastone"] - 200}
    assert G[S == kit.RUBBLE].max() < 1  # (on boulders the size that asks for a row to every step would make each as large as a house)
    plain = made(step)[0]
    assert kit.STONE not in plain.S and P[:, 1].max() == pytest.approx(np.asarray(plain.P)[:, 1].max(), abs=.1)


def test_a_maya_stair_has_a_row_of_stones_to_every_step():
    from photocopy import teocalli
    k, _, _, _ = made({"is": "teocalli", "colour": teocalli.LIME, "stones": .34, "size": [55, 55], "tall": 24, "top": [19, 19], "tiers": 9, "panels": 14, "stairs": {"sides": ["front"], "wide": 9}})
    G = np.asarray(k.G)
    assert set(k.S) == {kit.LICHEN} and set(G.round(3)) == {.34, teocalli.STAIR}


def test_the_sphinx_is_all_blocks_or_all_rock_in_every_triangle_and_his_rock_lies_in_ledges():
    from photocopy import sphinx
    k, P, _, T = made({"is": "sphinx", "tall": 20.2, "worn": 1})
    G = np.asarray(k.G)
    assert set(G.round(2)) == {sphinx.FACED, 5.06, 5.1} and np.ptp(G[T], axis=1).max() < .1
    y, z = np.linspace(4, 12, 400), np.zeros(400) + 3
    eaten = sphinx._beds(np.zeros(400), y, z)
    assert np.ptp(eaten) > .3 and 3 <= (np.diff(np.sign(np.diff(np.convolve(eaten, np.ones(9) / 9, "valid")))) < 0).sum() <= 40
