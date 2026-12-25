"""What lies on the ground, the tufts its grass is drawn with, and the leaves that fall on it."""
import json
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import floor, library, plants, surface, trees, tufts
from photocopy.raster import Grid


def ids(pack):
    return {q["id"] for q in library.surfaces(pack)["kinds"]}


def test_every_ground_it_can_ask_for_is_in_the_library():
    known, seen = ids(floor.PACK) | ids(floor.LOOSE) | set(floor.FINER), set()
    pale = np.array([.1, .1, .1])
    for kind in ("temperate", "boreal", "heath", "coast", "alpine", "steppe", "desert", "mediterranean", "tropic"):
        for dry in (False, True):
            seen.add(floor.soil(kind, "Somewhere", pale, 100, dry))
        for month in range(1, 13):
            for damp in (False, True):
                a, b, share = floor.wood([], kind, month, damp)
                seen |= {a, b}
                assert 0 < share < 1
    seen |= {floor.soil("steppe", "Iceland boreal birch forests", pale, 10), floor.soil("tropic", "Somewhere", np.array([.4, .15, .08]), 10)}
    for black in (False, True):
        seen |= set(floor.stones(np.full((8, 8), surface.GRAVEL, np.uint8), 1.0, black)[:2])
    assert seen <= known, seen - known


def test_stones_by_a_river_are_a_rivers_stones():
    k = np.full((200, 200), surface.GRASS, np.uint8)
    k[:, 90:110] = surface.GRAVEL
    assert floor.stones(k, 1.0, False)[0] == "gravel"
    k[:, 110:130] = surface.BED
    assert floor.stones(k, 1.0, False)[0] == "river-stones"
    fell = k == surface.GRAVEL
    assert floor.stones(k, 1.0, False, fell)[0] == "gravel"  # under a cliff they are broken, not rolled
    fell[:, 98:] = False
    assert floor.stones(k, 1.0, False, fell)[0] == "river-stones"


def test_a_roads_shoulder_is_crushed_fine(tmp_path):
    k = np.full((200, 200), surface.GRASS, np.uint8)
    k[:, 90:110] = surface.GRAVEL
    k[:, 94:106] = surface.ASPHALT
    assert floor.stones(k, 1.0, False)[0] == "gravel"
    doc = {}
    size = floor.lend({"7": ["gravel", "gravel", .15, 0.], "verge": ["road-grit", "road-grit", 0., 0.]}, doc, tmp_path)
    assert floor.lend({"7": ["gravel", "gravel", .15, 0.]}, {}, tmp_path) == size  # it is the gravel's own picture, laid smaller
    grit, gravel = (next(q for q in doc["materials"]["list"] if q["id"] == i)["sizes"][0] for i in ("road-grit", "gravel"))
    assert grit["metres"] < .5 * gravel["metres"] and grit["depth"] < .3 * gravel["depth"] and grit["files"] == gravel["files"]


def test_one_size_of_a_surface_can_be_lent(tmp_path):
    whole, n = library.lend_surfaces(floor.LOOSE, ["gravel"], tmp_path)
    one, m = library.lend_surfaces(floor.LOOSE, ["gravel"], tmp_path, only=1)
    assert len(whole["list"][0]["sizes"]) == 3 and len(one["list"][0]["sizes"]) == 1 and m < n
    assert one["list"][0]["sizes"][0]["metres"] == whole["list"][0]["sizes"][1]["metres"]


def test_tufts_say_what_they_are_and_are_there():
    pack = json.loads((library.HOME / "tuft" / "tuft.json").read_text())
    for q in pack["kinds"]:
        assert 0 < q["cover"] < 1 and 0 < q["seeded"] < q["pictures"] and q["tall"] > 0 and q["wide"] > 0
        assert all((library.HOME / "tuft" / f).is_file() for f in q["files"].values())


def test_a_world_gets_at_most_four_tufts(tmp_path):
    p = dict(sward=[[round(.05 + .05 * i, 2), 1.0, 4.0, (i % 5) / 5, .5, .1, .2, 0, 0] for i in range(17)], kind="temperate", flora=dict(grasses=[]))
    size = tufts.lend(p, {q: 1 / 16 for q in range(16)}, tmp_path)
    assert 1 <= len(p["tufts"]) <= 4 and size > 0 and len(p["tuft"]) == 17
    assert max(p["tuft"]) < len(p["tufts"]) and all((tmp_path / f).is_file() for t in p["tufts"] for f in t["files"].values())


def world(season=11, lat=41.0, look="oak", kind="temperate"):
    g = Grid(64, 128)
    T = np.zeros((1, 12), np.float32)
    T[0] = [10, 0, -20, 14, 5, trees.NAMES.index(look), .1, .12, .04, 1, 0, -1]
    k = np.full((256, 256), surface.GRASS, np.uint8)
    k[:, 200:] = surface.BED
    return SimpleNamespace(grids=[g], frame=SimpleNamespace(lat=lat, lon=0), data=dict(trees=T, classes=[k], plants=dict(low=np.zeros((128, 128), np.uint8), kind=kind)))


def test_leaves_lie_under_the_tree_that_dropped_them():
    a = plants.fallen(world(), 11)
    r, c = np.unravel_index(a[..., 3].argmax(), a.shape[:2])
    assert abs((c + .5) * 2 - 64 - 10) <= 3 and abs((r + .5) * 2 - 64 + 20) <= 3
    assert a[r, c, 3] > .3 and a[r, c, 0] > a[r, c, 1] > a[r, c, 2]
    assert a[0, 0, 3] < .01 and a[:, 100 // 1 + 1:, 3].max(initial=0) == 0


def test_the_wind_strews_a_few_leaves_out_over_the_open():
    w = world()
    near = w.data["trees"]
    w.data["trees"] = np.repeat(near, 12, 0)
    w.data["trees"][:, 2] = np.linspace(-60, 60, 12)
    w.data["trees"][:, 0] = -60
    a = plants.fallen(w, 11)[..., 3]
    r, c = 32, 40  # some seventy metres from any of them
    assert .003 < a[r, c] < .1 < a[r, 2]


def test_green_grass_lies_on_closed_turf_with_twigs_in_it_only_by_a_wood():
    got = []
    for cut, wood in ((0, 20), (254, 20), (0, 0)):
        k = np.full((256, 256), surface.GRASS, np.uint8)
        k[:, :wood] = surface.FOREST
        d = dict(plants=dict(kind="temperate", season=6, straw=.1, low=np.full((128, 128), cut, np.uint8)), classes=[k], colours=[np.full((256, 256, 3), .1, np.float32)])
        w = SimpleNamespace(grids=[Grid(64, 256)], frame=SimpleNamespace(lat=40.77, lon=-73.97), origin_elevation=20, data=d)
        got.append(floor.lay(w)[surface.GRASS])
    assert [q[0] for q in got] == ["mown-turf"] * 3
    assert [q[1] for q in got] == ["turf", "mown-turf", "thin-turf"]


def test_a_flower_knows_how_much_of_its_season_is_over():
    q = SimpleNamespace(form="lupine", colour=(.1, .1, .4), h=(.4, .9), per={}, known=dict(m=(6, 8)), leaf=(.1, .1, .1), name="", latin="")
    late = [plants._flowers([q], .1, m)[0]["late"] for m in (6, 7.5, 8.9)]
    assert late == [0, .5, .97]
    q.known = dict(m=(11, 2))
    assert plants._flowers([q], .1, 1)[0]["late"] == .5


def test_lupines_are_dry_stalks_once_the_rabbitbrush_flowers():
    brush = [SimpleNamespace(known=dict(bloom=((.7, .5, .02), (8, 10))))]
    lupine, yarrow = dict(months=(6, 8), late=.7, leaf=None), dict(months=(6, 9), late=.5, leaf=None)
    now = plants._over([lupine, yarrow], brush, 8)
    assert now[0]["late"] == 1 and now[0]["leaf"][0] > now[0]["leaf"][1] and now[1] == yarrow
    assert plants._over([lupine], brush, 7) == [lupine]


@pytest.mark.parametrize("season, look, lat, kind", [(6, "oak", 41, "temperate"), (11, "spruce", 41, "temperate"), (11, "oak", 10, "tropic")])
def test_no_leaves_in_summer_under_spruce_or_in_the_tropics(season, look, lat, kind):
    assert plants.fallen(world(season, lat, look, kind), season) is None


def test_grass_loses_the_blue_of_the_air_and_a_lawn_is_green():
    seen = np.array([.062, .092, .050], np.float32)
    k = np.full((64, 64), surface.GRASS, np.uint8)
    w = SimpleNamespace(data=dict(colours=[np.tile(seen, (32, 32, 1))], classes=[k]))
    cut = np.zeros((16, 16), bool)
    cut[:, 8:] = True
    plants.tended(w, cut)
    c = w.data["colours"][0]
    assert np.allclose(c[5, 2, :2], seen[:2]) and c[5, 2, 2] < .04
    assert c[5, 28, 1] > c[5, 28, 0] * 1.4


@pytest.mark.parametrize("seen, paved", [((.32, .30, .28), True), ((.30, .24, .13), False), ((.06, .09, .04), False)])  # concrete, withered grass, green grass
def test_a_plaza_that_the_map_calls_a_park_is_paved(seen, paved):
    c, k, low = np.zeros((128, 128, 3), np.float32) + (.06, .09, .04), np.full((256, 256), surface.GRASS, np.uint8), np.full((64, 64), 254, np.uint8)
    c[40:80, 40:80] = seen
    w = SimpleNamespace(data=dict(colours=[c], classes=[k]), grids=[Grid(32, 64)], credits={"naip": ""})
    area = plants.unlawn(w, low)
    assert (350 < area < 520) == paved and (k[120, 120] == surface.PAVING) == paved and (low[30, 30] == 0) == paved
    assert k[8, 8] == surface.GRASS and low[2, 2] == 254
    w.credits = {}
    assert plants.unlawn(w, low) == 0


def test_a_lawn_somebody_has_told_of_is_no_plaza_however_pale():
    c, k, low = np.zeros((128, 128, 3), np.float32) + (.32, .30, .28), np.full((256, 256), surface.GRASS, np.uint8), np.full((64, 64), 254, np.uint8)
    w = SimpleNamespace(data=dict(colours=[c], classes=[k], grounds=[dict(geom=shapely.box(-20, -20, 0, 20), laid="grass")]), grids=[Grid(32, 64)], credits={"air": ""})
    assert plants.unlawn(w, low) > 0
    assert k[128, 80] == surface.GRASS and k[128, 180] == surface.PAVING


def test_a_lawn_somebody_has_told_of_is_green_where_the_satellite_saw_a_quay():
    k, cut = np.full((128, 128), surface.GRASS, np.uint8), np.ones((64, 64), bool)
    w = SimpleNamespace(data=dict(colours=[np.zeros((64, 64, 3), np.float32) + (.30, .29, .27)], classes=[k], grounds=[dict(geom=shapely.box(-20, -20, 0, 20), laid="grass")]), grids=[Grid(32, 64)])
    plants.tended(w, cut)
    c = w.data["colours"][0]
    assert c[32, 20, 1] > 1.4 * c[32, 20, 0] and c[32, 20, 1] > 2 * c[32, 20, 2] and abs(c[32, 50, 1] - c[32, 50, 0]) < .05


def test_the_credit_of_the_haze_is_not_that_of_a_picture_from_an_aeroplane():
    """Else every place takes a satellite's ten metres for such a picture, and the credit of the real one is lost."""
    from pathlib import Path
    from photocopy import build
    assert 'w.credits["air"]' not in Path(build.__file__).read_text()


def test_dry_ground_is_left_alone():
    seen = np.array([.17, .13, .10], np.float32)
    w = SimpleNamespace(data=dict(colours=[np.tile(seen, (32, 32, 1))], classes=[np.full((64, 64), surface.GRASS, np.uint8)]))
    plants.tended(w, np.ones((16, 16), bool))
    assert np.allclose(w.data["colours"][0], seen)


def test_tall_dry_grass_hides_the_red_earth_and_short_grass_does_not():
    seen = np.array([.17, .13, .10], np.float32)
    for tall, moves in ((.52, True), (.32, False)):
        sward = [[0.] * 9 for _ in range(17)]
        sward[surface.GRASS] = [tall, .8, 3.4, .65, .48, .2, .95, 0, .15]
        w = SimpleNamespace(data=dict(colours=[np.tile(seen, (32, 32, 1))], classes=[np.full((64, 64), surface.GRASS, np.uint8)], plants=dict(sward=sward, straw=.9)))
        plants.golden(w)
        c = w.data["colours"][0][3, 3]
        assert (c[2] < .085) == moves and abs(c @ [.3, .6, .1] - seen @ [.3, .6, .1]) < 1e-3


def test_a_corner_of_ploughland_brings_no_pictures_of_its_own():
    out = {surface.SCRUB: ["loam", "straw", .45, .2], surface.SOIL: ["loam", "straw", .25, .1], surface.FIELD: ["tilth", "straw", .15, .1], surface.GRAVEL: ["gravel", "desert-ground", .25, .15]}
    kept = floor.thrift(out, {surface.SCRUB: .8, surface.SOIL: .1, surface.FIELD: .003, surface.GRAVEL: .02})
    assert kept[surface.FIELD][:2] == ["loam", "straw"] and kept[surface.SCRUB] == out[surface.SCRUB]
    assert kept[surface.GRAVEL][:3] == ["gravel", "gravel", 0.]  # stones stay stones, without the rarer kind among them
    assert floor.thrift(out, {surface.FIELD: .5, surface.SOIL: .5})[surface.FIELD] == out[surface.FIELD]


def test_earth_between_a_fields_plants_is_no_darker_for_their_green():
    k = np.full((64, 64), surface.FIELD, np.uint8)
    of = lambda c: floor.leafy(k, np.zeros((64, 64, 3), np.float32) + c)
    assert of((.050, .058, .037)) == .8 and of((.20, .15, .10)) == 0
    assert floor.leafy(np.full((64, 64), surface.GRASS, np.uint8), np.zeros((64, 64, 3))) == 0


@pytest.mark.parametrize("season", [1, 4, 7, 10])
def test_a_drenched_wood_of_any_trees_lies_under_moss(season):
    oak, spruce = SimpleNamespace(latin="Quercus petraea"), SimpleNamespace(latin="Picea sitchensis")
    for trees_ in ([(oak, 1.)], [(spruce, 1.)], [(oak, .7), (spruce, .3)], []):
        first, second, share = floor.wood(trees_, "temperate", season, True, drenched=True)
        assert first == "moss-and-leaves" and second != first and 0 < share < 1


def test_the_wind_off_the_sea_cuts_what_stands_on_a_cliff_and_not_what_stands_inland():
    g = Grid(256., 256)
    x, z = g.centres()
    up = np.where(x < -100, 0, 40.).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[up], data=dict(water_sea=[x < -110]))
    cut = plants.blown(w)
    at = lambda a: float(cut[64, int((a + 256) / 4)])
    assert cut.shape == (128, 128) and at(-95) > .8 > at(0) > at(100) and at(240) < .1 and at(-200) == 0
    w.ground = [np.where(x < -110, 0, 1.5).astype(np.float32)]  # a beach
    assert plants.blown(w) is None
    assert plants.blown(SimpleNamespace(grids=[g], ground=[up], data={})) is None


def test_no_bush_stands_in_the_reach_of_the_waves():
    g = Grid(128., 256)
    z, x = np.meshgrid(*(np.arange(256) - 127.5,) * 2, indexing="ij")
    k = np.full((512, 512), surface.ROCK, np.uint8)
    k[400:] = surface.PAVING
    up = np.where(x < 0, -2, np.minimum(x * .5, 12)).astype(np.float32)  # rock that rises one in two out of an open sea
    w = SimpleNamespace(grids=[g], ground=[up], origin_elevation=0., data=dict(water_sea=[x < 0], classes=[k], covers=[None]))
    at = lambda *p: list(plants.salted(w, *np.float32(p).T))
    assert at((2, 0), (5, 0), (9.5, 0), (40, 0), (2, 100)) == [True, True, False, False, False]  # a street tree on a quay is looked after
    w.data["covers"] = [np.full((64, 64), 95)]
    assert not any(at((2, 0), (5, 0)))  # and mangroves root there
    w.data["water_sea"] = [None]
    assert not any(at((2, 0)))


def test_ground_between_the_bushes_gets_back_the_light_they_took():
    g = Grid(256., 256)
    k = np.full((512, 512), surface.SCRUB, np.uint8)
    k[:, :100] = surface.GRASS
    c = np.full((512, 512, 3), (.13, .11, .08), np.float32)
    w = lambda kind, c: SimpleNamespace(grids=[g], data=dict(colours=[c], classes=[k], plants=dict(kind=kind)))
    plants.bared(w("steppe", pale := c.copy()))
    ratio = pale / c
    assert 1.2 < ratio[256, 256, 1] < 1.35 and ratio[256, 256, 0] > ratio[256, 256, 2] and np.allclose(ratio[256, 20], 1)
    plants.bared(w("steppe", lush := np.full_like(c, 1) * np.float32([.05, .09, .03])))
    assert np.allclose(lush[256, 256], [.05, .09, .03])  # green ground is turf
    spots = c.copy()
    spots[::12, ::12] = spots[1::12, ::12] = (.06, .08, .04)  # bushes seen one by one: the earth is laid where they stood
    plants.bared(w("desert", spots))
    assert np.allclose(spots[252, 252], spots[258, 258], rtol=.12) and spots[252, 252, 0] > 1.1 * spots[252, 252, 1]
    rust = np.full_like(c, 1) * np.float32([.20, .084, .041])
    plants.bared(w("desert", red := rust.copy()))
    assert (red[..., 0] / red[..., 1]).max() > 1.1 * .20 / .084, "red sand is redder than the picture from the air, which has gray brush in every square"
    plants.bared(w("temperate", same := c.copy()))
    assert np.allclose(same, c)


def test_a_trodden_walk_beside_a_moat_in_a_town_is_no_river_bar():
    k = np.full((64, 64), surface.PAVING, np.uint8)
    k[20:30], k[30:40] = surface.GRAVEL, surface.BED
    assert floor.stones(k, 1.0, False)[0] == "walk-grit"


def test_a_stony_beach_has_no_road_shoulder():
    """Vancouver's seawall, 2026-12-25: a strip of road grit ran along the top of the beach, because the path over it is asphalt."""
    sand = np.zeros((64, 64), bool)
    sand[24:40, 20:44] = True
    chips = np.kron(sand, np.ones((2, 2), bool))
    assert floor.ashore(chips, sand)
    chips[:30] = True  # and yards of gravel farther off have no say in it
    assert floor.ashore(chips, sand)
    chips[:], sand[28:] = True, False  # nor have they where somebody told of the beach
    assert not floor.ashore(chips, sand) and floor.ashore(chips, sand, np.kron(sand, np.ones((2, 2), bool)))
    assert not floor.ashore(chips, np.zeros((64, 64), bool)) and not floor.ashore(chips, None)


def test_a_town_s_lawns_are_as_green_as_the_lawns_round_them():
    g = Grid(256., 256)
    k = np.full((512, 512), surface.PAVING, np.uint8)
    k[100:200, 100:400] = k[300:400, 100:400] = surface.GRASS
    c = np.full((512, 512, 3), (.12, .12, .12), np.float32)
    c[100:200, 100:400], c[300:400, 100:400] = (.05, .07, .03), (.12, .10, .10)  # one lawn the picture has as it is, one it has mixed with the walls round it
    w = lambda c: SimpleNamespace(grids=[g], frame=SimpleNamespace(lat=40.4, lon=-3.7), origin_elevation=650, when=SimpleNamespace(month=8), data=dict(colours=[c], classes=[k], plants=dict(kind="temperate", straw=.1, low=np.full((256, 256), 254))))
    plants.lawned(w(new := c.copy()))
    assert np.allclose(new[150, 250], c[150, 250], atol=1e-4) and np.allclose(new[250, 250], c[250, 250])
    assert new[350, 250, 1] > 1.2 * new[350, 250, 0] and new[350, 250, 1] > 1.8 * new[350, 250, 2]
    bad = w(old := c.copy())
    bad.data["plants"] |= dict(straw=.8, low=np.where(np.arange(256) > 250, 254, 0) * np.ones((256, 1)))  # in August in Madrid nothing is green
    plants.lawned(bad)
    assert np.allclose(old, c)
    c[100:200, 100:400] = (.15, .19, .12)
    pale = w(new := c.copy())
    pale.data["plants"]["straw"] = .8  # but a park's lawn is watered, and no lawn is as light as the stone round it
    plants.lawned(pale)
    assert new[150, 250, 1] > 1.2 * new[150, 250, 0] and new[150, 250, 1] > 1.8 * new[150, 250, 2] and new[150, 250] @ (.3, .6, .1) < .15


def test_the_lanes_of_a_village_by_the_water_are_no_beach():
    k = np.full((256, 256), 1, np.uint8)
    k[126:130] = 7  # a lane
    way = SimpleNamespace(geom=shapely.LineString([(-64, 0), (64, 0)]), props={"subtype": "road", "class": "service", "width_rules": [{"value": 4}]})
    w = SimpleNamespace(data=dict(near=dict(segment=[way], building=[]), fine=Grid(64, 256)))
    assert floor.driven(w, k) > .9
    k[200:240] = 7  # and a wide beach
    assert floor.driven(w, k) < .2
    w.data["near"]["segment"] = []
    assert floor.driven(w, k) == 0
