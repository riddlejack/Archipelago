"""What stands wall to wall with a castle's name is a castle, and a pub that is called one is not."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import buildings, castles, facades as fa, geo, landmarks
from photocopy.sources.overture import Feature


def _world(name, kind="historic_site"):
    w = SimpleNamespace(place={"cc": "DE"}, frame=geo.Frame(50.0, 10.0), data={"near": {"place": [Feature(shapely.Point(0, 0), {"basic_category": kind, "confidence": .9, "names": {"primary": name}})]}}, said=[])
    w.note = lambda *a: w.said.append(a)
    return w


def _court():
    """A hall with a round stair tower drawn as a part, a gatehouse that touches it, and a farm across the yard."""
    tower = shapely.Point(12, 0).buffer(2.8)
    hall = {"id": "hall", "height": 45.0, "facade_material": "stone", "facade_color": "#FFFFFF",
            "parts": [({"height": 52.0, "roof_shape": "onion", "roof_height": 10.0, "roof_color": "#008000"}, tower)]}
    return [(hall, shapely.box(-15, -10, 15, 10), True), ({"id": "gate", "height": 12.0}, shapely.box(16, -5, 26, 5), True), ({"id": "farm", "height": 9.0, "class": "farm"}, shapely.box(27, -5, 40, 5), True),
            ({"id": "far", "height": 9.0}, shapely.box(80, -5, 90, 5), True)]


def test_a_castle_is_all_that_stands_round_its_court():
    raw = _court()
    assert castles.mark(_world("Schloss Neuschwanstein"), raw) == 2
    assert [bool(r[0].get("castle")) for r in raw] == [True, True, False, False]
    q = raw[0][0]["parts"][0][0]
    assert q["castle"] and q["roof_shape"] == "pyramidal" and q["roof_height"] == 10 and q["roof_color"] != "#008000"
    f = fa.choose(raw[0][0], 45, 600, "germany", np.random.default_rng(0), .5)
    assert f.name == "castle hall" and f.wall == fa.PUNCHED and f.ww < 1.2
    assert raw[1][0]["facade_material"] == "stone"  # of the gatehouse nobody said what it is made of
    assert q["facade_color"] == raw[0][0]["facade_color"] and "facade_material" not in raw[2][0]


def test_a_great_hall_has_few_and_tall_floors():
    from photocopy.buildings import storeys
    look = lambda h, a: fa.choose({"castle": True}, h, a, "germany", np.random.default_rng(0), .5)
    hall, tower, wing = look(46, 497), look(52, 25), look(12, 210)
    assert [f.name for f in (hall, tower, wing)] == ["castle hall", "castle tower", "castle"]
    assert storeys(hall, 0, 34, .4, 5).floors == 4 and 5 <= storeys(hall, 0, 34, .4, None).floors + 1 <= 7
    assert tower.ww < hall.ww and tower.bay > 2 * hall.bay


def test_an_inn_or_a_street_by_that_name_is_none():
    assert castles.mark(_world("The Castle Inn", "pub"), _court()) == 0
    low = [({"id": str(i), "height": 9.0}, shapely.box(12 * i - 20, -5, 12 * i - 8, 5), True) for i in range(4)]
    assert castles.mark(_world("Burg"), low) == 0  # no tower: a row of houses
    assert castles.mark(_world("Neuschwanstein Tickets"), _court()) == 0


def test_a_real_onion_stays_one():
    p = castles._capped({"roof_shape": "onion", "roof_height": 5.0}, shapely.Point(0, 0).buffer(2.5))
    assert p["roof_shape"] == "onion"


def test_a_town_called_burg_is_no_castle():
    assert castles._called("Wartburg", "DE") and castles._called("Burg Eltz", "DE") and castles._called("Château de Chenonceau", "FR")
    assert not castles._called("Hamburg Dungeon", "DE") and not castles._called("Gettysburg Museum", "US") and not castles._called("Hamburger Kunsthalle", "DE")


def test_an_abbeys_ranges_are_of_its_stone_and_the_shop_next_door_is_not():
    from photocopy import castles

    class W:
        place, data = {"cc": "FR"}, {}
        frame = type("F", (), dict(latlon=staticmethod(lambda x, z: (48.6, -1.5))))
        note = staticmethod(lambda *a, **k: None)
    raw = [({"id": "a", "class": "church", "subtype": "religious", "names": {"primary": "Église abbatiale"}}, shapely.box(0, 0, 60, 20), True), ({"id": "b"}, shapely.box(0, 20, 40, 32), True),
           ({"id": "c", "class": "retail", "subtype": "commercial"}, shapely.box(60, 0, 75, 20), True), ({"id": "d"}, shapely.box(0, 50, 40, 62), True)]
    assert castles.cloisters(W, raw) == 1
    assert raw[1][0]["castle"] and raw[1][0]["facade_material"] == "granite" and not any(q[0].get("castle") for q in (raw[0], *raw[2:]))


def test_what_stands_alone_within_a_castle_is_of_the_castle():
    raw = [({"id": "hall", "height": 12.0}, shapely.box(-15, -10, 15, 10), True), ({"id": "barracks", "height": 14.0, "subtype": "entertainment"}, shapely.box(60, 0, 100, 25), True),
           ({"id": "house", "height": 9.0}, shapely.box(60, 60, 70, 70), True)]
    assert castles.mark(_world("Edinburgh Castle", "castle"), raw) == 2 and not raw[2][0].get("castle")
    assert castles.mark(_world("Edinburgh Castle"), raw[1:]) == 0  # (a sight by that name, with no tower)


def test_an_abbeys_ranges_stand_under_few_roofs():
    from photocopy import roofs
    long = shapely.union_all([shapely.box(0, 0, 44, 16), shapely.box(30, 14, 44, 40), *[shapely.box(x, -1.5, x + 1.2, 1) for x in range(2, 42, 6)], shapely.box(-4, 5, 1, 9)])
    many, few = roofs.inferred(long, 20.0, "hipped", 1.1, most=10.0), roofs.inferred(long, 20.0, "hipped", 1.1, most=10.0, few=True)
    pitched = [b for b in few if b.kind != roofs.FLAT]
    assert len(pitched) == 2 < len([b for b in many if b.kind != roofs.FLAT]), "a range and its wing; no roof of its own for a buttress or a stair"
    assert shapely.union_all([b.poly for b in few]).area > .99 * long.area


def test_buttresses_stand_out_of_the_wall_and_below_its_eaves():
    import numpy as np
    from photocopy import buildings, castles
    M = buildings.Mesh()
    castles.buttresses(M, (0.0, 0.0), (1.0, 0.0), 24.0, 10, 0.0, 14.0)
    P = np.array(M.P)
    assert 1.2 < P[:, 2].max() < 1.4 and P[:, 1].max() < 13.5 and P[:, 0].min() >= 0 and P[:, 0].max() <= 24


def test_an_upper_court_is_paved_and_not_roofed():
    raw = _court() + [({"id": "terrace", "height": 6.0, "roof_shape": "flat"}, shapely.box(-15, 11, 26, 30), True)]
    w = _world("Schloss Neuschwanstein")
    w.data["near"]["land_use"] = [Feature(shapely.box(-16, 10, 30, 32), {"class": "pedestrian"})]
    castles.mark(w, raw)
    assert raw[-1][0]["roof_material"] == "paving" and "roof_color" not in raw[-1][0]
    assert raw[0][0].get("roof_material") != "paving"


def test_a_court_between_walls_is_level():
    from photocopy import build
    from photocopy.raster import Grid
    g = Grid(64, 128)
    x, z = g.centres()
    h = (4 + .02 * x + 7 * np.exp(-((x - 14) ** 2 + (z - 6) ** 2) / 30)).astype(np.float32)  # half a tower's foot in the survey
    walls = [shapely.box(-30, -30, -20, 30), shapely.box(20, -30, 30, 30), shapely.box(-20, -30, 20, -18)]
    w = SimpleNamespace(grids=[g], ground=[h.copy()], note=lambda *a: None, data={"scans": [None], "near": {
        "building": [Feature(q, {"height": 12}) for q in walls], "land_use": [Feature(shapely.box(-20, -18, 20, 18), {"class": "pedestrian"})]}})
    build._courts(w)
    court = (np.abs(x) < 19) & (np.abs(z) < 17)
    assert np.ptp(w.ground[0][court]) < 1.5 and abs(np.median(w.ground[0][court]) - 4) < .5
    assert (w.ground[0][np.abs(x) > 30] == h[np.abs(x) > 30]).all()
    w.data["near"]["building"], w.ground[0] = w.data["near"]["building"][:1], h.copy()  # a square open to three sides is what the survey says it is
    build._courts(w)
    assert (w.ground[0] == h).all()


def test_a_tower_in_the_town_wall_stands_little_higher_than_the_wall():
    w = _world("Old town", "attraction")
    w.data["near"]["infrastructure"] = [Feature(shapely.LineString([(0, 0), (200, 0)]), {"class": "city_wall"}), Feature(shapely.Point(150, 0).buffer(6), {"class": "defensive"})]
    raw = [({"id": "a", "name": "Tour du Nord"}, shapely.Point(50, 0).buffer(5), True), ({"id": "b"}, shapely.Point(150, 0).buffer(6), True), ({"id": "house"}, shapely.box(80, 1, 90, 9), True),
           ({"id": "told", "name": "Tour du Roi", "height": 21.0}, shapely.Point(100, 0).buffer(5), True), ({"id": "off", "name": "Tour Eiffel"}, shapely.Point(100, 90).buffer(5), True)]
    assert castles.on_walls(w, raw) == 2
    assert [r[0].get("height") for r in raw] == [9.5, 9.5, None, 21.0, None]


def test_a_wing_as_white_as_the_rest_is_of_the_same_stone():
    raw = _court()
    raw[0][0]["parts"].append(({"height": 20.0, "facade_color": "#FFFFFF"}, shapely.box(10, 5, 15, 10)))
    castles.mark(_world("Schloss Neuschwanstein"), raw)
    wing = raw[0][0]["parts"][1][0]
    assert wing["facade_material"] == "stone" and wing["facade_color"] == raw[0][0]["facade_color"] != "#FFFFFF"


def test_no_panels_within_a_towns_wall():
    w = _world("Old town", "attraction")
    w.frame = SimpleNamespace(latlon=lambda x, z: (48.64, -1.51))
    w.data["near"]["infrastructure"] = [Feature(shapely.box(0, 0, 150, 150).exterior, {"class": "city_wall"})]
    raw = [({"id": "in"}, shapely.box(50, 50, 60, 60), True), ({"id": "out"}, shapely.box(200, 50, 210, 60), True)]
    assert castles.old_town(w, raw) == 1 and raw[0][0]["old_town"] == "stone" and "old_town" not in raw[1][0]  # (granite country)


def test_a_range_with_one_stair_drawn_stays_whole():
    hall, stair = shapely.box(31, -10, 60, 10), shapely.box(40, 0, 44, 4)
    raw = [({"id": "church", "class": "church", "subtype": "religious", "names": {"primary": "Église abbatiale"}}, shapely.box(0, -12, 30, 12), True),
           ({"id": "hall", "parts": [({}, hall), ({"height": 21.0}, stair)]}, hall, True),
           ({"id": "lodging", "names": {"primary": "Logis abbatiaux"}}, shapely.box(0, 20, 30, 30), True), ({"id": "house"}, shapely.box(0, -40, 30, -28), True)]
    w = _world("x")
    w.frame = SimpleNamespace(latlon=lambda x, z: (48.636, -1.511))
    assert castles.cloisters(w, raw) == 2
    assert raw[1][0]["range"] and "parts" not in raw[1][0] and raw[2][0]["range"] and "range" not in raw[3][0]


def test_within_a_towns_wall_no_block_of_flats_stands():
    from photocopy import vernacular as v
    home = v.local({"cc": "FR"}, 48.636, -1.511)
    for k in range(40):
        p = {"id": str(k), "class": ["apartments", "hotel", None, "house"][k % 4], "old_town": True}
        f = fa.choose(p, 9.0 + k % 14, 90 + 20 * k, "france", np.random.default_rng(k), (k * .37) % 1, False, True, None, home)
        assert f in [fa.FAMILIES[n] for n, _ in home.low], (k, f)


def test_a_fort_of_which_only_the_lighthouse_is_drawn_is_still_a_fort():
    from photocopy import landmarks
    from photocopy.buildings import Job, build_one
    fort, light = shapely.box(-25, -25, 25, 25), shapely.box(-2, -2, 2, 2)
    p = {"height": 15.0, "name": "Fort Point", "parts": [({"height": None}, light)]}
    kin, f = landmarks.look("castle", p, "north_america", fort.area, 7, "US", 37.8)
    R = build_one(Job(fort, 0., 0., 15., 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}))
    P = np.asarray(R[0], float)
    assert np.ptp(P[:, 0]) > 48 and 9 < P[:, 1].max() < 24


def test_a_fort_built_for_cannon_has_neither_teeth_nor_a_keep():
    from photocopy import landmarks
    from photocopy.buildings import Job, build_one
    fort = shapely.box(-25, -25, 25, 25).difference(shapely.box(-12, -12, 12, 12))
    p = {"height": 13.7, "name": "Fort Point", "castle": True, "guns": True}
    kin, f = landmarks.look("castle", p, "north_america", fort.area, 7, "US", 37.8)
    for near in (True, False):
        P = np.asarray(build_one(Job(fort, 0., 0., 13.7, 0, None, None, fa.settle(f, 7), 7, near, {**p, "look": kin}))[0], float)
        assert abs(P[:, 1].max() - 13.7) < .3 and np.abs(P[:, 0]).max() < 26.5


def test_a_castle_in_the_thick_of_a_town_leaves_the_neighbours_their_houses():
    """Vernazza: twelve houses that lean on Castello Doria were castle too, and its tower had its height over the sea."""
    w = _world("Castello Doria", "castle")
    w.place["cc"] = "IT"
    houses = [({"id": f"h{i}"}, shapely.box(20 + 9 * (i % 8), -40 + 9 * (i // 8), 29 + 9 * (i % 8), -31 + 9 * (i // 8)), True) for i in range(56)]
    raw = [({"id": "c", "name": "Castello Doria", "height": 9.0}, shapely.box(-12, -12, 20, 12), True), ({"id": "t", "height": 60.0}, shapely.box(-2, 12, 2, 16), True), *houses]
    assert castles.mark(w, raw) == 2
    assert raw[0][0]["castle"] and raw[1][0]["castle"] and 20 < raw[1][0]["height"] < 30 and not any(r[0].get("castle") for r in raw[2:])
    # drawn as a yard with a tower in it (`yards`), it needs no neighbour's house for a keep
    raw = [({"id": "w", "castle": True, "class": "tower", "height": 15.0}, shapely.Point(-40, 0).buffer(3.6), True), *[({"id": f"n{i}"}, q, True) for i, (_, q, _) in enumerate(houses)], ({"id": "near"}, shapely.box(2, 2, 10, 10), True)]
    assert castles.mark(w, raw) == 0 and not raw[-1][0].get("castle")


def test_a_hotel_called_a_chateau_is_no_castle():
    """The Château Frontenac: its neighbours made up a castle, and the hotel itself was left out of its own first view."""
    f = lambda q, **p: Feature(q, {"names": {"primary": p.pop("name")} if "name" in p else None, **p})
    walls = [f(shapely.box(-120, 20, -80, 60)), f(shapely.box(40, 20, 80, 60))]
    sight = [f(shapely.Point(9, 9), name="Château Frontenac", basic_category="landmark", confidence=.95)]
    w = SimpleNamespace(place={"cc": "CA"}, data={"near": {"building": walls, "place": sight}})
    assert len(castles.asked(w)) == 2
    w.data["near"]["building"].append(f(shapely.box(-50, -50, 40, 20), name="Fairmont Le Château Frontenac", **{"class": "hotel"}))
    assert castles.asked(w) == []


def test_no_guessed_house_sticks_out_of_the_crown():
    from photocopy import buildings, facades
    family = next(f for f in facades.FAMILIES.values() if f.name == "ligurian tower")
    job = lambda i, high, **more: SimpleNamespace(poly=shapely.box(9 * i, 0, 9 * i + 8, 8), ground=0.0, height=high, near=True, tags=more, laser=None, family=family)
    row = [job(0, 9.), job(1, 9.5), job(2, 21.), job(3, 9.), job(4, 10.)]
    assert buildings.crowned(row) == 1 and 8 < row[2].height < 12.5
    row = [job(0, 9.), job(1, 9.5), job(2, 21., num_floors=6), job(3, 9.), job(4, 10.)]
    assert buildings.crowned(row) == 0  # the map has counted its floors


def test_what_leans_on_a_cathedral_is_no_townhouse():
    w = _world("Dom", "attraction")
    w.frame = SimpleNamespace(latlon=lambda x, z: (50.9413, 6.9583))
    w.note = lambda *a: None
    raw = [({"id": "dom", "class": "cathedral", "subtype": "religious"}, shapely.box(0, 0, 140, 60), True), ({"id": "yard"}, shapely.box(20, 60.3, 40, 70), True), ({"id": "inn", "class": "hotel"}, shapely.box(50, 60.3, 70, 70), True),
           ({"id": "far"}, shapely.box(20, 80, 40, 90), True)]
    assert castles.cloisters(w, raw) == 1 and raw[1][0]["range"] and "range" not in raw[2][0] and "range" not in raw[3][0]


def test_a_hill_of_towers_that_nobody_calls_a_castle_is_one():
    """Each house of the Hohensalzburg has a name of its own on the map and none says castle: it stood there as a street of town houses in pink and orange."""
    box = lambda x, z, s: shapely.box(x - s / 2, z - s / 2, x + s / 2, z + s / 2)
    house = lambda k, name, g, **q: ({"id": str(k), "name": name, "class": None, "subtype": None, **q}, g, True)
    towers = [house(k, n, box(x, z, 8)) for k, (n, x, z) in enumerate([("Glockenturm", 0, 0), ("Reißturm", 90, 5), ("Krautturm", 60, 60), ("Hasenturm", 5, 70), ("Schmiedturm", 45, -20)])]
    halls = [house(10, "Hoher Stock", box(45, 25, 34)), house(11, "Schüttkasten", box(20, 40, 20))]
    w = SimpleNamespace(place={"cc": "AT"}, data={"near": {}}, note=lambda *a, **k: None, height=lambda x, z, *_: np.zeros(np.shape(np.atleast_1d(x))))
    raw = towers + halls + [house(20, None, box(400, 0, 12))]
    assert castles.mark(w, raw) == 7
    ours = raw[:7]
    assert all(r[0].get("castle") and r[0]["facade_color"] == ours[0][0]["facade_color"] for r in ours) and not raw[7][0].get("castle")
    assert ours[5][0]["height"] > 1.4 * ours[6][0]["height"] and sum(r[0]["height"] > ours[6][0]["height"] for r in ours[:5]) == 5
    # a town with towers is thick with houses, and stays a town
    town = towers + [house(100 + k, None, box(10 + 13 * (k % 7), 5 + 12 * (k // 7), 11), **{"class": "house"}) for k in range(42)]
    assert castles.mark(w, town) == 0


def test_a_tower_drawn_stage_by_stage_keeps_its_stages():
    """The Kremlin's towers stood there as tall brick boxes, though the map has every tent and gable of them."""
    box = lambda r: shapely.box(-r, -r, r, r)
    told = [({"height": 11.0, "roof_shape": "flat"}, box(5)), ({"height": 15.0, "min_height": 11.5}, box(3.2)), ({"height": 26.5, "min_height": 16.0}, box(2.2)), ({"height": 30.5, "min_height": 26.5, "roof_shape": "pyramidal"}, box(1.9))]
    assert buildings._drawn({}, box(5), told)
    assert not buildings._drawn({}, box(5), told[:2]) and not buildings._drawn({}, box(5), None)


def test_a_wall_between_towers_is_no_house():
    """The Kremlin's walls had sash windows, front doors and stoops."""
    tower = lambda x, name: ({"id": name, "name": name}, shapely.box(x - 5, -5, x + 5, 5), True)
    thin = shapely.box(5, -2, 95, 2)
    raw = [tower(0, "Secret Tower"), tower(100, "Alarm Tower"), tower(200, "Senate Tower"), ({"id": "a", "height": 12.0, "facade_color": "#EC8859"}, thin, True),
           ({"id": "b", "class": "garages"}, shapely.box(105, -2, 195, 2), True), ({"id": "c"}, shapely.box(5, 40, 95, 44), True)]
    w = SimpleNamespace(data={"near": {}}, note=lambda *a: None)
    assert [r[0]["id"] for r in castles.curtains(w, raw)] == ["Secret Tower", "Alarm Tower", "Senate Tower", "b", "c"]
    (f,) = w.data["near"]["infrastructure"]
    assert f.props["class"] == "castle_wall" and f.props["height"] == 12 and abs(f.geom.length - 90) < 6 and 1.5 < f.props["thick"] < 2.2
    assert np.abs(shapely.get_coordinates(f.geom)[1:-1, 1]).max() < .5, "along its middle"
    castles.curtains(w, raw)
    assert len(w.data["near"]["infrastructure"]) == 1, "and once"


def test_a_tower_wears_the_hat_the_laser_has_seen():
    """Carcassonne's thirty towers had flat tops with teeth, and their steep hats are what one knows it by."""
    from photocopy import towers
    round_ = shapely.Point(0, 0).buffer(4.5)
    x, z = (v.ravel() for v in np.meshgrid(np.arange(-4.5, 4.6, .5), np.arange(-4.5, 4.6, .5)))
    k = np.hypot(x, z) < 4.4
    x, z = x[k], z[k]
    job = lambda y: SimpleNamespace(poly=round_, ground=10.0, laser=(x, z, y, .5))
    eave, tip = towers._hat(job(33 - np.hypot(x, z) / 4.5 * 9))
    assert abs(eave - 24) < .3 and 32.5 < tip < 34.5
    assert towers._hat(job(np.full(len(x), 24.0))) is None, "flat"
    assert towers._hat(job(24 + 9.0 * (np.hypot(x, z) < 1.5))) is None, "a turret on its top"
    assert towers._hat(SimpleNamespace(poly=round_, ground=10.0, laser=None)) is None


def test_no_teeth_north_of_the_alps_but_on_a_romantics_castle():
    def dressed(name, cc):
        w = SimpleNamespace(place={"cc": cc})
        raw = [({"id": "a", "name": name}, shapely.box(0, 0, 20, 20), True)]
        castles._dress(w, raw, [0], [raw[0][1]], {0}, [])
        return bool(raw[0][0].get("untoothed"))
    assert dressed("Festung Hohensalzburg", "AT") and not dressed("Schloss Neuschwanstein", "DE") and not dressed("Castello Scaligero", "IT")


def _church_of(parts, base):
    from photocopy import landmarks, masses
    from photocopy.buildings import Job, build_one
    f = fa.FAMILIES["civic"]
    look, fam = landmarks._church("Собор", {"class": "cathedral"}, "east_europe", base.area, np.random.default_rng(3), lambda *a: a[0], f, "RU", 55.7)
    j = Job(base, 0., 0., 30., 0, None, None, fa.settle(fam, 7), 7, True, {"name": "Собор", "class": "cathedral", "parts": parts, "look": look})
    return masses.from_parts(j, parts, 30.), build_one(j)


def test_a_dome_drawn_in_slices_is_a_dome_and_its_drum_carries_it():
    c = shapely.Point(0, 0)
    ring = lambda r: c.buffer(r, quad_segs=6)
    parts = [({"height": 20.}, shapely.box(-8, -8, 8, 8)), ({"min_height": 20., "height": 32.5}, ring(3.2)), ({"min_height": 32.5, "height": 35.}, ring(3.2)), ({"min_height": 33., "height": 34.}, ring(3.6)),
             *(({"min_height": 35 + .5 * i, "height": 35.5 + .5 * i}, ring(r)) for i, r in enumerate((2.9, 2.4, 1.9, 1.4, 1., .6)))]
    A, R = _church_of(parts, shapely.box(-8, -8, 8, 8))
    bulbs = [m for m in A if m.role == "drum" and m.cap]
    assert len(bulbs) == 1 and bulbs[0].cap == "onion" and bulbs[0].eave < 33.6 and len(A) == 3
    V, K = np.asarray(R[0]), np.asarray(R[3])
    up = V[(np.hypot(V[:, 0], V[:, 2]) < 4) & (V[:, 1] > 19), 1]
    assert not (np.diff(np.unique(np.round(np.sort(up), 1))) > 9).any()  # no drum is left out under it
    assert V[K == 8, 1].min() > 30  # and no roof of its own between the two


def test_a_castle_in_the_south_has_low_roofs_of_clay():
    f = lambda where: fa.choose({"castle": True}, 12, 600, where, np.random.default_rng(0), .5)
    assert f("iberia").pitch < .45 and f("iberia").roof_skin == fa.TILE and not f("iberia").dormers
    assert f("france").pitch > 1 and f("france").roof_skin == fa.SLATE


def test_a_stage_that_carries_the_next_has_no_roof():
    body, hall = shapely.box(0, 0, 11, 11), shapely.box(11, 0, 40, 11)
    parts = [({"height": 26.0}, body), ({"height": 31.0, "min_height": 26.0}, body.buffer(.5)), ({"height": 50.0, "min_height": 31.0, "roof_shape": "hipped"}, body.buffer(-.8)), ({"height": 9.0}, hall)]
    assert [q.get("roof_shape") for q, _ in buildings._carried(parts)] == ["flat", "flat", "hipped", None]


def test_a_castle_drawn_in_parts_without_heights_still_has_towers():
    """Segovia's Alcázar: the map tells every turret and its roof, and how high none of them is."""
    dot = lambda x, z, r: shapely.Point(x, z).buffer(r)
    keep, hall = shapely.box(0, 0, 14, 20), shapely.box(14, 0, 50, 20)
    parts = [({"roof_shape": "flat"}, keep), ({"roof_shape": "gabled"}, hall), ({"roof_shape": "onion"}, dot(50, 0, 3)), ({"roof_shape": "onion"}, dot(50, 20, 1.3))]
    parts += [({"roof_shape": "flat"}, dot(x, z, 1.3)) for x, z in [(0, 0), (14, 0), (0, 20), (14, 20), (0, 10)]]
    out = castles._silhouette({"height": 16.0, "parts": parts})
    high = [q.get("height") for q, _ in out]
    assert high[0] >= 28 and high[1] is None and out[2][0]["roof_shape"] == "cone" and 22 < high[2] < 34 and out[3][0]["min_height"] > 5
    assert all(q["height"] > high[0] and q["min_height"] > 16 for q, _ in out[4:])
    told = [({**parts[0][0], "height": 30.0}, keep), *parts[1:]]
    assert castles._silhouette({"height": 16.0, "parts": told}) is told


def test_a_storey_through_which_towers_rise_has_no_roof_of_its_own():
    """Lübeck's Holstentor: two round towers, and a middle house drawn storey by storey through both. Its upper floor had been cut down to a slope, and one saw the sky there."""
    low, mid = shapely.box(-6, -20, 6, 20), shapely.box(-6, -20, 6, 20)
    a, b = shapely.box(-6, -20, 6, -8), shapely.box(-6, 8, 6, 20)
    sub = [({"min_height": 7.5, "height": 13.0}, low), ({"min_height": 13.0, "height": 18.5}, mid), ({"height": 38.0, "roof_shape": "pyramidal"}, a), ({"height": 38.0, "roof_shape": "pyramidal"}, b)]
    assert [q.get("roof_shape") for q, _ in buildings._carried(sub)] == ["flat", "flat", "pyramidal", "pyramidal"]
    assert landmarks.GATE.search("Holstentor") and landmarks.GATE.search("Brama Floriańska") and not landmarks.GATE.search("Golden Gate")


def test_a_small_castle_drawn_as_one_outline_is_a_wall_round_a_yard_with_a_tower():
    outline = shapely.Point(0, 0).buffer(14)
    near = {"infrastructure": [], "place": []}
    w = SimpleNamespace(place={"cc": "IT"}, data={"near": near}, height=lambda x, z, k=None: np.asarray(x, float) * .2, note=lambda *a: None)
    raw = [({"id": "a", "name": "Castello Doria"}, outline, True), ({"id": "b", "name": "Castello di Sotto", "height": 12.0}, outline, True), ({"id": "c", "name": "Bar Castello", "class": "retail"}, outline, True)]
    got = castles.yards(w, raw)
    p, g, _ = got[0]
    assert p["class"] == "tower" and g.area < 45 and g.centroid.x > 5 and got[1:] == raw[1:]  # on the highest of its rock
    wall, = near["infrastructure"]
    assert wall.props["class"] == "castle_wall" and wall.geom.is_ring and wall.geom.length > 70
    castles.yards(w, raw)
    assert len(near["infrastructure"]) == 1
    turret = shapely.box(-2, -2, 2, 2)
    near["infrastructure"].append(Feature(turret, {"id": "t", "class": "defensive", "height": 60.0}))
    got = castles.yards(w, [*raw, ({"id": "t", "height": 60.0}, turret, True)])
    assert [p["height"] for p, g, _ in got if g.area < 60] == [18.4]  # the map's own tower, as high as it is over its rock and not over the sea; and no second one beside it
