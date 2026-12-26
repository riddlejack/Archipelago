"""Which houses stand where, and the shapes a region adds to them."""
import math
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import buildings as B, carpentry, facades as fa, roofs, vernacular as v


def test_every_region_names_houses_that_exist():
    for q in v.LOCALS:
        assert q.low and q.high and q.lone and q.most >= 2
        assert all(n in fa.FAMILIES and w > 0 for m in (q.low, q.high, q.lone) for n, w in m), q.name
        assert all(s < n and w < e for s, n, w, e in q.boxes), q.name
        assert all(n in fa.FAMILIES and w > 0 for n, w in q.tall), q.name
    for f in v.HOUSES:
        assert all(len(c) == 7 and fa.linear(c) for c in (*f.walls, *f.trim, *f.sash, *f.accent, *f.roof)), f.name


@pytest.mark.parametrize("cc, lat, lon, name", [
    ("NO", 67.93, 13.09, "the coast of northern Norway"), ("NO", 59.91, 10.75, "Oslo and Trondheim"), ("NO", 61.0, 9.0, None), ("IT", 44.107, 9.727, "the Ligurian coast"), ("IT", 45.485, 12.417, "Burano"), ("IT", 45.434, 12.339, "Venice"),
    ("IT", 41.89, 12.49, "Rome"), ("IT", 45.47, 9.19, None), ("DE", 50.113, 8.682, "the German cities built anew"), ("DE", 51.05, 9.45, "the half timbered towns of Germany"), ("IT", 40.85, 14.27, "old Naples"), ("RU", 69.35, 88.20, "the towns of the Russian north"), ("RU", 43.115, 131.88, "the Russian Far East"), ("RO", 44.43, 26.10, "the middle of Vienna, Pest and Bucharest"), ("RO", 44.94, 26.02, "the towns of Romania"),
    ("MX", 32.53, -117.04, "the dry north of Mexico"), ("MX", 17.06, -96.72, "the colonial towns of Mexico and Central America"), ("AR", -54.8, -68.3, "Patagonia"), ("AR", -34.6, -58.38, "the towns of the Plate"), ("CL", -27.15, -109.43, "Easter Island"),
    ("CA", 63.75, -68.52, "the Canadian Arctic"), ("CA", 60.72, -135.06, "the Yukon and the Northwest Territories"), ("AQ", -77.85, 166.67, "Antarctica"), ("FR", 45.76, 4.84, "the towns of France"), ("GB", 50.83, -1.70, "the brick and thatch of the south"), ("GB", 51.507, -.128, "central London"), ("GB", 51.545, -.115, "inner London"), ("GB", 51.4968, -.1545, "the stucco squares of London"), ("GB", 51.06, .4, "the Weald and the east"), ("GB", 51.93, -1.72, "the Cotswolds"), ("AT", 47.562, 13.649, "the Salzkammergut"),
    ("GE", 41.69, 44.807, "old Tbilisi"), ("MV", 4.1755, 73.509, "Male"), ("MV", 4.25, 73.4, "the atolls"), ("US", 29.93, -90.09, "New Orleans"), ("JP", 35.0, 135.77, "old Kyoto"), ("JP", 36.555, 136.644, "the snowy coast of Japan"), ("JP", 35.68, 139.7, None), ("AE", 25.08, 55.14, "the Gulf"),
    ("US", 40.755, -73.98, None), ("US", 40.73, -73.99, "the tenement quarters of New York"), ("US", 37.77, -122.42, None), ("US", 40.726, -73.514, "the Levittowns"), ("US", 43.615, -116.20, "the towns of the dry West"), ("US", 35.595, -82.55, "the mountain South"), ("SD", 15.6, 32.5, "the towns of the Sudan")])
def test_a_place_finds_its_region(cc, lat, lon, name):
    assert getattr(v.local({"cc": cc}, lat, lon), "name", None) == name


def drawn(cc, lat, lon, n=300, **p):
    home, known = v.local({"cc": cc}, lat, lon), v.Counted(lat, lon)
    rng = np.random.default_rng(4)
    return [fa.choose(p, 7, 90, "north" if cc == "NO" else "britain", rng, float(rng.random()), home=v.counted(home, known), lean=known.lean) for _ in range(n)]


@pytest.mark.parametrize("cc, lat, lon, not_there", [("RU", 55.755, 37.617, "log izba"), ("CH", 47.37, 8.54, "alpine"), ("IR", 35.70, 51.40, "arid earth"), ("PK", 31.55, 74.34, "arid earth"), ("NL", 52.09, 5.12, "british semi"), ("MN", 47.92, 106.91, "japan house"), ("DK", 55.68, 12.57, "half timbered")])
def test_a_big_city_is_not_built_of_cottages(cc, lat, lon, not_there):
    home, rng = v.local({"cc": cc}, lat, lon), np.random.default_rng(4)
    for height in (7, 15):
        got = [fa.choose({"class": "apartments" if height > 10 else "house"}, height, 160, "alps" if cc == "CH" else "arid", rng, float(rng.random()), home=home).name for _ in range(200)]
        assert got.count(not_there) < 30


def test_towers_of_the_gulf_are_mostly_glass():
    home, rng = v.local({"cc": "AE"}, 25.08, 55.14), np.random.default_rng(4)
    got = [fa.choose({"class": "apartments"}, 130, 900, "arid", rng, float(rng.random()), home=home).name for _ in range(300)]
    assert np.mean(["glass" in n for n in got]) > .6


def test_houses_are_what_the_almanac_counted():
    lofoten = [f.skin for f in drawn("NO", 67.93, 13.09)]
    assert np.mean([s in (fa.DECK, fa.CLAPBOARD) for s in lofoten]) > .95
    forest = drawn("GB", 50.83, -1.70)
    assert .003 < np.mean([f.thatch for f in forest]) < .3 and np.mean([f.skin == fa.BRICK for f in forest]) > .5


def test_storeys_keep_to_the_region():
    known, home, rng = v.Counted(67.93, 13.09), v.local({"cc": "NO"}, 67.93, 13.09), np.random.default_rng(1)
    n = [known.storeys(home, 90, False, rng) for _ in range(300)]
    assert max(n) <= home.most and {1.0, 1.5, 2.0} == set(n)
    assert known.storeys(home, 20, True, rng) == 1


def test_a_row_is_cut_into_houses_and_a_house_is_not():
    rng = np.random.default_rng(2)
    row = shapely.affinity.rotate(shapely.box(0, 0, 40, 10), 27)
    cells = v._cut(row, 5.6, rng, 11)
    assert len(cells) == 7 and sum(c.area for c in cells) == pytest.approx(400, rel=.01)
    assert shapely.union_all(cells).symmetric_difference(row).area < 1
    assert len(v._cut(shapely.box(0, 0, 14, 9), 8, rng, 18)) == 1
    home = v.local({"cc": "IT"}, 44.107, 9.727)
    raw = [({"id": "a"}, row, True, None), ({"id": "b", "class": "church"}, shapely.affinity.translate(row, 100), True, None), ({"id": "c", "height": 9.0}, shapely.affinity.translate(row, 200), True, None)]
    out = v.plots(raw, home, {"a": {}})
    assert [q[0]["id"] for q in out[:2]] == ["a", "b"]  # a photo has read the first, and the second is a church
    assert len(out) == 9 and len({q[0]["id"] for q in out}) == 9 and all(q[0]["row"] and 5 < q[0]["height"] < 13 for q in out[2:])
    assert len(v.plots([({"id": "d", "subtype": "entertainment", "num_floors": 3}, row, True, None)], home, {})) == 1  # Pisa's Camposanto, a museum round a court, had been twenty small houses


def job(name, poly, height=5.0, room=9.0, **k):
    f = fa.settle(replace(fa.FAMILIES[name], **k), 5)
    n = len(poly.exterior.coords) - 1
    face = [B.SIDE] * n
    r = roofs.rings(poly)[0]
    d = np.roll(r, -1, 0) - r
    face[int(np.hypot(*d.T).argmax())] = B.FRONT
    e = np.column_stack([face, np.full(n, -1e9), np.zeros(n), np.zeros(n), np.full(n, room)])
    return B.Job(poly, 0.0, 0.0, height, 0, None, None, f, 5, True, {"id": "x"}, edges=e)


def kinds(j):
    P, N, U, K, R, T, rows, *_ = B.build_one(j)
    assert np.isfinite(P).all() and U.min() >= 0 and U.max() < 655
    return P, K, rows


HOUSE = shapely.box(0, 0, 11, 8)


@pytest.mark.parametrize("name", [f.name for f in v.HOUSES])
def test_every_house_can_be_built(name):
    f = fa.FAMILIES[name]
    j = job(name, HOUSE, f.gh + f.fh + .3, frame=float(f.frame > 0), porch=float(f.porch > 0))
    P, K, rows = kinds(j)
    assert (K == B.WALL).any() and P[:, 1].max() < 16
    assert (K == B.PITCHED).any() or f.pitched < 1


def test_shapes_a_region_adds():
    plain = kinds(job("nordland house", HOUSE, corners=0, porch=0))
    assert len(kinds(job("nordland house", HOUSE, porch=0))[0]) > len(plain[0])  # boards down the corners
    assert len(kinds(job("nordland house", HOUSE, porch=1))[0]) > len(plain[0]) + 100
    P, K, _ = kinds(job("half timbered", HOUSE, 5.6))
    walls = P[K == B.WALL]
    low, high = walls[walls[:, 1] < 1], walls[walls[:, 1] > 4]
    assert np.ptp(low[:, 0]) + np.ptp(low[:, 2]) <= np.ptp(high[:, 0]) + np.ptp(high[:, 2]) and (K == B.TIMBER).any()  # the upper floor stands out
    P, K, _ = kinds(job("sf victorian", HOUSE, 9.6, flight=1, projecting=0))
    out = P[(K == B.TRIM) & ((P[:, 0] < -3) | (P[:, 0] > 14) | (P[:, 2] < -3) | (P[:, 2] > 11))]
    assert len(out)  # the foot of the front steps
    assert len(kinds(job("sf victorian", HOUSE, 9.6, 3.0, flight=1, projecting=0))[0]) < len(P)  # none where the pavement is close


class Place:
    def height(self, x, z):
        return np.where(np.asarray(z) > 4, -2.0, 1.0)


def test_a_house_at_the_water_stands_on_posts():
    f, rng = replace(fa.FAMILIES["rorbu"], shore=1.0), np.random.default_rng(3)
    shore = lambda x, z: (np.maximum(4 - np.asarray(z, float), 0), np.zeros(np.shape(z)))
    r = np.asarray(HOUSE.exterior.coords)[:-1]
    ground = Place().height(r[:, 0], r[:, 1])
    floor, posts, deck, rail = carpentry.afloat(Place(), HOUSE, f, -2.0, 0.0, ground, shore, [HOUSE], rng)
    assert floor >= 1.75 and len(posts) >= 4 and min(p[:, 2].min() for p in posts) == -2
    j = replace(job("rorbu", HOUSE), base=-2.0, ground=floor, floor=floor, posts=posts, deck=deck, rail=rail)
    P, K, rows = kinds(j)
    assert P[K == B.WALL][:, 1].min() > 1.4 and P[K == B.TIMBER][:, 1].min() < -2
    dry = lambda x, z: (np.full(np.shape(x), 200.0), np.zeros(np.shape(x)))
    assert carpentry.afloat(Place(), HOUSE, f, 1.0, 1.0, np.ones(4), dry, [], rng) is None


def test_no_two_neighbours_share_a_colour():
    jobs = [replace(job("ligurian tower", shapely.box(6 * i, 0, 6 * i + 6, 9)), seed=i) for i in range(30)]
    pairs = np.array([(i, k) for i in range(30) for k in (i - 1, i, i + 1) if 0 <= k < 30]).T
    v.repaint(jobs, pairs, None)
    walls = [j.family.walls for j in jobs]
    assert all(len(w) == 1 for w in walls) and all(a != b for a, b in zip(walls, walls[1:]))
    male = [job("male block", HOUSE)]
    v.repaint(male, np.zeros((2, 1), int), None)
    assert male[0].family.trim == male[0].family.walls  # its parapet is painted with the wall


def test_the_ridge_follows_the_habit():
    along = lambda b: abs(b.planes[0][0]) < abs(b.planes[0][1])  # the slopes fall north and south: the ridge runs east
    one = lambda way: roofs.inferred(shapely.box(0, 0, 8, 7), 5, "gabled", .8, way=way)[0]
    assert along(one((1, 0))) and not along(one((0, 1)))
    odd = shapely.Polygon([(0, 0), (9, 5), (4, 8), (1, 6), (-1, 3)])
    assert any(b.kind != roofs.FLAT for b in roofs.inferred(odd, 5, "hipped", .8))


def test_an_outline_that_crosses_itself_is_still_covered():
    bow = shapely.Polygon([(0, 0), (4, 4), (4, 0), (0, 4), (-1, 2), (-2, 2)])
    assert roofs.triangles(bow).shape[1:] == (3, 2)


def test_a_roof_is_cut_on_an_outline_that_crosses_itself():
    bow = shapely.Polygon([(0, 0), (4, 4), (4, 0), (0, 4)])
    got = roofs.facets(bow, [(1, 0, 0), (-1, 0, 4)])
    assert abs(sum(p.area for p, _ in got) - 8) < .01


def test_what_somebody_saw_wins_over_every_count():
    from photocopy import dossier
    say = {"house.family": dict(value={"newari house": .9, "painted concrete": .1}), "house.wall_colour": dict(value={"white": 1}), "house.plot": dict(value=4.5)}
    fact = lambda name: dossier._told(say[name], name) if name in say else None
    place = dict(cc="NP")
    home = v.told(v.local(place, 27.674, 85.429), fact)
    assert dict(home.low) == {"newari house": .9, "painted concrete": .1} == dict(home.high) and home.plot == 4.5
    assert v.told(None, fact).low == home.low and v.told(None, lambda name: None) is None
    c = v.Counted(27.674, 85.429, fact)
    assert c.painted(fa.FAMILIES["painted concrete"], "house", 3).walls == (v.almanac.SWATCH["white"],)
    assert c.painted(fa.FAMILIES["newari house"], "house", 3) is fa.FAMILIES["newari house"]  # bare brick is nobody's paint
    say["house.wall"] = dict(value={"brick": 1})
    mix = dict(v.Counted(27.674, 85.429, fact).lean((("newari house", 1), ("painted concrete", 3)), "house"))
    assert mix["newari house"] > .95 * sum(mix.values())


def test_a_country_without_a_region_takes_the_roofs_counted_there():
    known = v.Counted(49.8, 24.0)  # Lviv
    plain, rng = fa.FAMILIES["spanish town"], np.random.default_rng(1)
    got = [v.roofed(plain, known, 6, "UA", rng) for _ in range(300)]
    flat = known.shape["house"].shares["flat"]
    assert abs(np.mean([f.pitched == 0 for f in got]) - flat) < .15
    assert len({f.roof_skin for f in got}) > 1
    assert v.roofed(fa.FAMILIES["church"], known, 6, "UA", rng) is fa.FAMILIES["church"]


def test_tall_houses_are_not_all_boards():
    home = v.local({"cc": "AT"}, 47.56, 13.65)
    got = [fa._choose({}, 6, 120, "alps", np.random.default_rng(i), .5, False, True, home, fall=5) for i in range(200)]
    assert all(f.skin != fa.DECK for f in got)


def test_a_tall_building_is_not_a_tall_cottage():
    home = v.local({"cc": "RU"}, 62.03, 129.73)  # Yakutsk
    blocks = [fa._choose({}, 15, 900, "east_europe", np.random.default_rng(i), .5, False, True, home).name for i in range(100)]
    assert not {"log izba", "german house"} & set(blocks)
    home = v.local({"cc": "AU"}, -27.47, 153.02)  # Brisbane
    blocks = [fa._choose({}, 20, 500, "australia", np.random.default_rng(i), .5, False, True, home).name for i in range(100)]
    assert "queenslander" not in blocks


def test_a_wing_does_not_come_out_of_a_hipped_end():
    """An L whose wing meets the main roof near its sloping end."""
    poly = shapely.Polygon([(0, 0), (20, 0), (20, 18), (12, 18), (12, 10), (0, 10)])
    blocks = roofs.inferred(poly, 5.0, "hipped", 1.0, None, 9.0)
    assert len(blocks) == 2
    wing = blocks[1]  # the main roof stands over x from 12 to 20
    inner = [min(a * x + b * z + c for a, b, c in wing.planes) for x, z in ((15.95, 5), (15, 5))]
    assert inner[0] < 5.4 and inner[1] < 6.5  # low where it ends, under the main roof
    assert min(a * 10 + b * 5 + c for a, b, c in wing.planes) > 8.5  # and its full height outside


def test_old_paris_is_not_modern():
    known = v.Counted(48.853, 2.3469)
    mix = dict(known.lean(fa.MIX["france+"], "flats"))
    assert mix["modern infill"] < .08 * sum(mix.values()) and mix["old french town"] > .15 * sum(mix.values())
    big = fa.FAMILIES["haussmann"]
    assert v.roofed(big, known, 18, "FR", np.random.default_rng(1)) is big


def test_an_old_house_on_a_slope_stands_on_one_level_footing():
    j = job("ligurian tower", shapely.box(0, 0, 9, 8), height=15.0)
    j.near, j.where, j.ground = True, "italy", 2.0
    info = np.array([[0, 0, a, b, 0] for a, b in ((0.0, 0.2), (0.2, 3.0), (3.0, 3.1), (3.1, 0.0))], float)
    level = B._footing(j, info)
    assert 0.3 < level < 3.22 and (3.22 - level) % j.family.fh == pytest.approx(0, abs=.01)  # whole floors lower than the highest ground it touches
    small = np.array([[0, 0, a, b, 0] for a, b in ((0.0, 0.2), (0.2, 1.6), (1.6, 1.6), (1.6, 0.0))], float)
    assert B._footing(j, small) == pytest.approx(1.72, abs=.01)  # on a gentler slope a foot of stone makes it level
    flat = np.array([[0, 0, 0.0, 0.3, 0]] * 4, float)
    assert B._footing(j, flat) is None
    # where the street runs along its low side, the house and its shop start at the street, not up on a wall
    down = np.array([[B.FRONT, 0, 0.0, 0.1, 9], [B.SIDE, 0, 0.1, 2.8, 0], [B.BACK, 0, 2.8, 2.8, 0], [B.SIDE, 0, 2.8, 0.0, 0]], float)
    j.edges = down
    assert B._footing(j, down) < .5
    j.where = "us west"  # San Francisco steps its houses down the hill instead
    assert B._footing(j, info) is None


def test_storeys_are_not_stretched():
    f = fa.FAMILIES["ligurian tower"]
    for H in np.arange(6, 22, .5):
        for told in (None, 2, 4):
            g = B.storeys(f, 0.0, float(H), 0.3, told)
            assert g.storey < f.fh * 1.36, (H, told, g)


def test_cornices_meet_at_the_corners():
    j = job("tenement", shapely.box(0, 0, 8, 20), height=16.0, cornice=(.57, 1.84), brackets=True)
    j.edges[:, 0] = B.FRONT
    M = B.Mesh()
    B.stand(j, M, roofs.inferred(j.poly, 16.0, "flat", 1.0, None, 16.0), np.random.default_rng(1))
    P = np.array(M.P)[np.array(M.K) == B.TRIM]
    rim = P[P[:, 1] > P[:, 1].max() - .05]
    for x, z in ((-.57, -.57), (8.57, -.57), (8.57, 20.57), (-.57, 20.57)):  # the gutter's outer corner, a whole one at each corner of the house
        assert np.hypot(rim[:, 0] - x, rim[:, 2] - z).min() < .01


def test_a_high_building_with_a_pitched_roof_in_old_europe_is_no_concrete_tower():
    rng = lambda i: np.random.default_rng(i)
    names = lambda p, where: {fa.choose(p, 33.0, 900.0, where, rng(i), i % 10 / 10).name for i in range(60)}
    assert names({"roof_shape": "gabled"}, "low") <= {"canal house", "gruenderzeit"}
    assert names({"sloped": True}, "germany") == {"gruenderzeit"}
    assert names({}, "low") & {q[0] for q in fa.TALL["low"]}


def test_a_wing_and_the_main_house_do_not_both_build_one_wall():
    from dataclasses import replace
    o = shapely.geometry.polygon.orient(shapely.Polygon([(62.8, 7.7), (68.5, -2.5), (69.3, -4.1), (65.5, -4.6), (48.4, -6.8), (47.8, 3), (56, 5.3), (60.2, 6.6), (62.3, 7.3)]), -1.0)
    f = replace(fa.FAMILIES["gruenderzeit"], pitched=1.0, gable=None, projecting=0.0, corners=0)
    j = B.Job(o, 0.0, 0.0, 18.0, 0, None, "gabled", f, 5, True, {"id": "x"})
    M = B.Mesh()
    B.stand(j, M, B.shape(j, np.random.default_rng(1))[0], np.random.default_rng(1))
    P, K, T = np.concatenate([np.atleast_2d(p) for p in M.P]).reshape(-1, 3), np.concatenate([np.atleast_1d(k) for k in M.K]).ravel(), np.concatenate([np.atleast_2d(t) for t in M.T]).reshape(-1, 3)
    c = np.asarray(o.exterior.coords)
    seen = []
    for p, q in zip(c, c[1:]):
        d = (q - p) / np.hypot(*(q - p))
        for s in np.arange(.4, np.hypot(*(q - p)) - .4, .5):
            m, hits = p + d * s, 0
            for t in T:
                a = P[t]
                u, v = (a[:, [0, 2]] - m) @ d, (a[:, [0, 2]] - m) @ np.array([-d[1], d[0]])
                if K[t[0]] in (B.WALL, B.BLANK) and np.abs(v).max() < .02 and np.ptp(u) > .5 and shapely.Polygon(np.column_stack([u, a[:, 1]])).contains(shapely.Point(1e-3, 9.137)):
                    hits += 1
            seen.append(hits)
    assert set(seen) == {1}


def test_raising_a_town_again_builds_only_the_houses_that_changed(monkeypatch):
    town = lambda tall: [job("gruenderzeit", shapely.box(i * 20, 0, i * 20 + 12, 10), height=12.0 + (tall if i == 7 else 0)) for i in range(201)]
    names = [str(i) for i in range(201)]
    B._RAISED.clear()
    B.assemble(town(0), names, workers=1)
    asked, was = [], B.build_one
    monkeypatch.setattr(B, "build_one", lambda j: asked.append(j) or was(j))
    again = B.assemble(town(6), names, workers=1)
    assert len(asked) == 1
    B._RAISED.clear()
    fresh = B.assemble(town(6), names, workers=1)
    assert all(np.array_equal(again[k], fresh[k]) for k in ("position", "index", "rows", "facts", "row"))
    B._RAISED.clear()


def test_a_lodge_in_the_rockies_is_built_of_logs():
    rng = np.random.default_rng(1)
    kinds = lambda lone, **p: [fa.choose(p, 5, 90, "mountain", rng, b, lone=lone, town=not lone).name for b in np.linspace(0, 1, 60)]
    assert kinds(True).count("log cabin") > 45 and kinds(False).count("us house") > 12


def test_cabins_in_a_wood_have_the_woods_own_trees():
    from photocopy import trees
    at = lambda n: np.column_stack([np.arange(n) % 8, np.arange(n) // 8]) * 25.0
    T = np.zeros((1, 4))
    assert trees.wild(T, at(16), np.array([.7]))[0] == 1  # a lodge in the forest
    assert trees.wild(T, at(16), np.array([.05]))[0] == 0  # a farm on the prairie
    assert trees.wild(T, at(60), np.array([.7]))[0] == 0  # a village


def test_a_church_is_of_the_stone_its_town_is_built_of():
    church = fa.FAMILIES["church"]
    granite = v.quarried(v.local({"cc": "FR"}, 48.636, -1.511), church)  # Mont Saint-Michel
    r, g, b = (int(granite.walls[0][i:i + 2], 16) for i in (1, 3, 5))
    assert max(r, g, b) - min(r, g, b) < 25  # grey, not honey
    assert v.quarried(v.local({"cc": "FR"}, 43.95, 4.8), church) is church and v.quarried(None, church) is church


def test_a_church_drawn_twice_is_not_as_high_as_its_spire():
    whole = shapely.box(0, 0, 60, 26)
    nave, tower = shapely.box(20, 6, 40, 16), shapely.box(5, 8, 17, 20)
    parts = [({"height": 78.5}, whole), ({"height": 38, "roof_height": 6, "roof_shape": "gabled"}, nave), ({"height": 53, "roof_height": 13, "roof_shape": "pyramidal"}, tower), ({"height": 79, "min_height": 40}, shapely.box(10, 13, 13, 16))]
    got = B._body(whole, parts)
    assert [q["height"] for q, _ in got] == [32, 38, 53, 79]
    from types import SimpleNamespace
    stays = B._apart(SimpleNamespace(data={"scans": [None]}), [({"class": "church", "height": 78.5, "parts": parts}, whole, True)], {0: {"what": "church"}})  # one of the great ones, raised by churches.py
    assert len(stays) == 1 and stays[0][0]["height"] == 78.5 and [q["height"] for q, _ in stays[0][0]["parts"]] == [32, 38, 53, 79]
    assert B._body(whole, parts[:1]) == parts[:1]  # nothing to tell it by
    block = [({"height": 20}, whole), ({"height": 19}, tower)]
    assert B._body(whole, block) == block


def test_an_old_wharf_is_one_tall_block_of_brick():
    long = shapely.box(0, 0, 40, 16)
    p = {"id": "a", "class": "apartments", "names": {"primary": "Anchor Brewhouse"}}
    q = v.works(p, long.area, "GB")
    assert q["works"] and 5 <= q["num_floors"] <= 7
    assert len(v.plots([(q, long, True, np.asarray(long.exterior.coords)[:-1])], v.local({"cc": "GB"}, 51.504, -.075), {})) == 1
    assert v.of_works("GB").skin == v.of_works("US").skin == fa.BRICK
    for other, area, cc in (({"names": {"primary": "Village Stores"}}, 640, "GB"), ({"names": {"primary": "Wharf Cottage"}}, 90, "GB"), ({"names": {"primary": "Canary Wharf Tower"}, "height": 235}, 3000, "GB"), ({"names": {"primary": "Old Brewery"}}, 640, "MA")):
        assert "works" not in v.works({"id": "b", **other}, area, cc)


def test_a_house_dug_into_an_alpine_slope_has_a_foot_of_stone_and_few_floors():
    j = job("salzkammergut", shapely.box(0, 0, 11, 9), height=9.0)
    j.near, j.where, j.ground = True, "alps", 5.0
    f = j.family
    for fall in (2.0, 6.0, 10.0):
        info = np.array([[0, 0, a, b, 0] for a, b in ((0.0, 0.0), (0.0, fall), (fall, fall), (fall, 0.0))], float)
        level = B._footing(j, info)
        assert fall + .12 - 2 * f.fh - .01 <= level <= fall + .12 and level > .3  # two floors at most below the ground behind it, and stone under that
    front = np.array([[B.FRONT, 0, 0.0, 0.0, 9], [B.SIDE, 0, 0.0, 10.0, 0], [B.BACK, 0, 10.0, 10.0, 0], [B.SIDE, 0, 10.0, 0.0, 0]], float)
    j.edges = front
    assert B._footing(j, front) > 3  # a street along its low side does not make it five floors high
    j.where = "italy"
    assert B._footing(j, front) < .5


def test_the_greek_mainland_builds_under_tiles_and_the_cyclades_do_not():
    at = lambda lat, lon: v.local(dict(cc="GR"), lat, lon)
    kastraki = at(39.7165, 21.6190)
    share = dict(kastraki.low)
    assert share["greek village house"] > .7 * sum(share.values()) and fa.FAMILIES["greek village house"].roof_skin == fa.TILE
    assert at(36.4613, 25.3753) is None and at(35.51, 24.02) is None  # Santorini, Crete
    assert at(39.967, 20.72).low[0][0] == "zagori stone" and at(36.454, 22.467).low[0][0] == "maniot tower"
    assert at(37.98, 23.73).high[0][0] == "aegean block"  # Athens is what it is


def test_where_roofs_are_flat_the_few_that_slope_are_the_ones_written_down():
    plain, rng = fa.FAMILIES["painted concrete"], np.random.default_rng(1)
    share = lambda at, cc: np.mean([v.roofed(plain, v.Counted(*at), 6, cc, rng).pitched for _ in range(400)])
    assert v.Counted(27.175, 78.042).shape["house"].shares["gabled"] > .7  # as counted round Agra
    assert share((27.175, 78.042), "IN") < .2
    assert share((19.0, 72.85), "IN") < .35  # Mumbai: a surer count
    said = SimpleNamespace(shares={"gabled": 1.0}, sure=1.0, how="told")
    told = v.Counted(27.175, 78.042, lambda name: said if name == "house.roof_shape" else None)
    assert np.mean([v.roofed(plain, told, 6, "IN", rng).pitched for _ in range(100)]) > .85  # somebody looked


def test_red_on_a_chart_is_the_regions_own_red():
    """Delft: three roofs in four are named "red" there, and the chart's red weathered to the brown of a barn."""
    from types import SimpleNamespace as NS
    from photocopy import facades as fa, vernacular as v
    home, f = NS(covers={"house": {"red": 1.0}}, colours={}), fa.FAMILIES["dutch town house"]
    got = {v.Counted.painted(home, f, "house", s).roof[0] for s in range(12)}
    assert got <= set(f.roof) and all(fa.linear(c)[0] > 3 * fa.linear(c)[2] for c in got)


def test_the_family_says_how_many_roofs_are_red_and_the_satellite_which():
    """From above all the tiles of Delft are a brown: the two reddest thirds of them are the orange ones."""
    from types import SimpleNamespace as NS
    from photocopy import facades as fa, vernacular as v
    f = fa.FAMILIES["dutch town house"]
    jobs = [NS(family=f, tags={"roof_seen": [.08 + .001 * i, .065, .05, .8]}) for i in range(60)]
    got = v._ranked(jobs)
    red = [fa.linear(got[i])[0] > 3 * fa.linear(got[i])[2] for i in range(60)]
    assert red == [False] * 20 + [True] * 40
    assert v._ranked(jobs[:9]) == {}


def test_the_old_middle_of_a_town_is_told_to_the_viewer():
    """Some twenty of its rules are for old towns only: small signs, doors in stone, shops behind piers. Finished places never said that they are one."""
    from photocopy import oldtowns
    assert all(oldtowns.old(*at) for at in ((51.0544, 3.7206), (52.0116, 4.3593), (43.3183, 11.3316)))  # Ghent, Delft, Siena
    assert not any(oldtowns.old(*at) for at in ((41.88, -87.62), (50.8467, 4.3525), (43.60, -110.80)))  # Chicago; a big city's middle, with rules of its own; Wyoming
