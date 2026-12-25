"""The almanac, the sheet of facts, roofs seen from above and corrections by hand: nothing here asks the network."""
import json
from datetime import datetime, timezone
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import above, almanac, dossier, geo, touches
from photocopy.almanac import nature, rock
from photocopy.build import World
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def world(lat=41.14, lon=-8.61):
    w = World(geo.Frame(lat, lon), datetime(2025, 6, 15, 15, tzinfo=timezone.utc), None)
    w.grids = [Grid(512, 1024), Grid(4096, 1024)]
    w.data = dict(near={}, mid={}, covers=[None, None], sats=[None, None])
    return w


def test_almanac_knows_one_country_from_another():
    share = lambda table, kind, what, *at: almanac.likely(table, kind, *at).shares[what]
    assert share("roof", "house", "tiles", 41.14, -8.61) > .9  # Porto
    assert share("roof", "house", "metal", -13.96, 33.77) > .7  # Lilongwe
    assert share("wall", "house", "wood", 67.93, 13.09) > .7  # Lofoten
    assert share("wall", "flats", "brick", 40.72, -73.99) > .7  # New York
    assert share("roof", "house", "turf", 47.56, 13.65) < .06  # one hut in the Alps does not make a country of turf
    a = almanac.likely("wall", "house", 51.5, -.1)
    assert abs(sum(a.shares.values()) - 1) < .01 and .5 < a.sure <= .92 and a.best == next(iter(a.shares))


def test_what_is_told_on_the_spot_weighs_most():
    base = almanac.likely("wall", "house", 41.14, -8.61).shares["stone"]
    assert almanac.likely("wall", "house", 41.14, -8.61, told={"stone": 300}).shares["stone"] > base + .3


def test_far_from_everything_there_is_still_an_answer():
    for lat, lon in ((-54.4, 3.4), (89, 10), (-80, -120), (0, -179.9)):
        assert almanac.likely("surface", "residential", lat, lon).best in almanac.SURFACES


def test_streets_nobody_described():
    a = almanac.likely("surface", "residential", 41.67, -70.0)  # Cape Cod, where mappers wrote down the sandy lanes
    bare = lambda s: sum(s[k] for k in almanac.LOOSE)
    assert bare(almanac.unsaid(a, 41.67, -70.0, 200).shares) < .5 * bare(a.shares)
    assert bare(almanac.unsaid(a, 41.67, -70.0, 200).shares) < bare(almanac.unsaid(a, 41.67, -70.0, 5).shares)


def test_colours_have_their_names():
    paint = lambda t: almanac.PAINTS[almanac.paint_of(t)]
    assert [paint(t) for t in ("white", "#808080", "maroon", "#8B4513", "#f5f5dc")] == ["white", "grey", "red", "brown", "cream"]
    assert almanac.paint_of("very nice") == almanac.paint_of(None) == -1


def test_rock_and_species(monkeypatch):
    from photocopy import net

    def shut(*a, **k):
        raise net.Unavailable("no network in tests")
    monkeypatch.setattr(rock, "named", shut)
    assert next(iter(rock.at(37.734, -119.637)["kinds"])) == "granite"  # El Capitan
    assert next(iter(rock.at(63.53, -19.51)["kinds"])) == "basalt"  # Skógafoss
    assert rock.at(31.588, -5.593, wet=.11)["kinds"] == dict(karst=.8, limestone=.2)  # the Todra's walls are hard limestone
    assert "slate" in rock.read_words("Interbedded shale and sandstone")
    met = [k.name for k in nature.met(-2.3, 34.8, "mammals")]
    assert "Crocuta crocuta" in met[:5] and "Ursus maritimus" not in met


def street(name, x, cls="residential", **p):
    return Feature(shapely.LineString([(x, -60), (x, 60)]), dict(id=f"{name}{x}", subtype="road", names=dict(primary=name) if name else None, **{"class": cls}, **p))


def test_sheet_brief_and_correction():
    w = world()
    w.data["near"] = w.data["mid"] = dict(building=[Feature(shapely.box(i * 12, 0, i * 12 + 9, 9), {"id": str(i), "class": "house", "facade_material": "stone"}) for i in range(30)], segment=[street("Rua A", -20), street("Rua B", -40)])
    w.data["records"], w.data["records_from"] = {g: nature.met(41.14, -8.61, g) for g in nature.GROUPS}, "iNaturalist"
    put = {}
    for part in (dossier._homes, dossier._roads, dossier._living):
        part(w, lambda name, value, how, source, sure, **more: put.__setitem__(name, dict(value=value, how=how, source=source, sure=sure, **more)))
    w.data["dossier"] = put
    f = w.fact("house.wall")
    assert f.told == 30 and f.shares["stone"] > .3 and w.fact("no such thing") is None
    assert "Quercus" in " ".join(w.fact("trees").value) and "Houses (30" in dossier.brief(w)
    json.dumps(put)

    w.data["touches"] = [dict(fact="house.wall", value={"plaster": 3, "brick": 1}, why="as the photo shows"), dict(fact="house.wall ", value="gold"), dict(fact="flats.wall", value="gold"), dict(road="Rua A", surface="stones", width=4), dict(road="Rua Z", surface="stones")]
    touches.correct(w)
    f = w.fact("house.wall")
    assert f.how == "told" and {k: s for k, s in f.shares.items() if s} == {"plaster": .75, "brick": .25} and f.shares["stone"] == 0
    assert w.data["near"]["segment"][0].props["road_surface"][0]["value"] == "paving_stones" and "road_surface" not in w.data["near"]["segment"][1].props
    assert len(w.data["touches_wrong"]) == 3


def test_stories_are_told_where_they_happened():
    flat = SimpleNamespace(frame=SimpleNamespace(xz=lambda la, lo: ((lo + 8) * 85000, (41 - la) * 111000)), height=lambda x, z: np.array([12.34]), data={"touches": [
        dict(story="A  duel was\nfought here.", at="41.001,-8.001", title="Two shots", why="a plaque"), dict(story="x" * 400, at="41,-8"), dict(story="Far away.", at="41.2,-8"), dict(story="Nowhere.")]})
    assert touches.stories(flat) == [dict(title="Two shots", text="A duel was fought here.", x=-85., y=12.3, z=-111.)]
    assert len(flat.data["touches_wrong"]) == 2


@pytest.mark.parametrize("sure,least,most", [(dict(earth=.5, gravel=.5), .95, 1), (dict(paved=1), 0, 0), (dict(paved=.5, stones=.5), .25, .75)])
def test_undescribed_streets_get_what_is_usual(sure, least, most):
    w = world()
    roads = [street(f"S{i}", (i % 20) * 50 - 500, **{}) for i in range(200)] + [street("told", 3, road_surface=[dict(value="gravel", between=None)]), street("brick", 3, road_surface=[dict(value="bricks", between=None)])]
    for i, f in enumerate(roads):
        f.geom = shapely.affinity.translate(f.geom, 0, (i // 20) * 100 - 500)
    w.data["near"] = dict(segment=roads)
    w.data["told"] = {"road.residential.surface": sure}
    dossier.unsaid(w)
    got = [bool({r["value"] for r in f.props.get("road_surface") or []} - {"paved"}) for f in roads[:200]]
    assert least <= np.mean(got) <= most
    assert roads[-2].props["road_surface"][0] == dict(value="gravel", between=None)
    assert roads[-1].props["road_surface"][0] == dict(value="bricks", between=None)  # which only a touch tells of


def test_a_street_has_one_surface_and_its_neighbours_have_a_say():
    def town(told):
        w = world()
        roads = [street(f"S{i}", (i % 20) * 30 - 300) for i in range(200)]
        for i, f in enumerate(roads):
            f.geom = shapely.affinity.translate(f.geom, 0, (i // 20) * 30 - 150)
        some = [street("Long Street", x) for x in (-250, 0, 250)]
        some[0].props["road_surface"] = [dict(value=told, between=None)]
        round_ = [street(f"T{i}", i * 20 - 200, road_surface=[dict(value=told, between=None)]) for i in range(20)]
        w.data["near"] = dict(segment=[*roads, *some, *round_])
        fact = dossier.fact
        dossier.fact = lambda w, name: SimpleNamespace(shares=dict(earth=.3, paved=.7), how="counted")
        try:
            dossier.unsaid(w)
        finally:
            dossier.fact = fact
        got = lambda f: next((r["value"] for r in f.props.get("road_surface") or []), "paved")
        return np.mean([got(f) != "paved" for f in roads]), [got(f) for f in some]
    paved, long_ = town("paved")
    bare, also = town("dirt")
    assert set(long_) == {"paved"} and set(also) == {"dirt"}
    assert paved < .1 and bare > .6


def test_roofs_from_above():
    """Red roofs in the west, grey in the east, every one smaller than a pixel."""
    w, rng = world(), np.random.default_rng(1)
    g = w.grids[1]
    some = [Feature(shapely.box(x, z, x + 9, z + 9), dict(id=f"{x:.0f}/{z:.0f}")) for x, z in rng.uniform(-3900, 3900, (30000, 2))]
    w.data["mid"], w.data["covers"] = dict(building=some, segment=[]), [None, np.full((g.n, g.n), 30, np.uint8)]
    F, _ = above._shares(w, 1, [f.geom for f in some])
    east = (np.arange(g.n) >= g.n // 2)[None, :, None]
    roof = np.where(east, [.2, .2, .2], [.3, .15, .1])
    w.data["sats"][1] = (F[0][..., None] * roof + (1 - F[0])[..., None] * np.array([.05, .08, .04]) + rng.normal(0, .004, (g.n, g.n, 3))).astype(np.float32)
    d = above.look(w)
    assert d["buildings"] == 30000
    seen = lambda side: np.median([f.props["roof_seen"][:3] for f in some if side * f.geom.centroid.x > 600], 0)
    assert np.allclose(seen(-1), [.3, .15, .1], atol=.03) and np.allclose(seen(1), .2, atol=.03)


def test_no_picture_no_colours():
    w = world()
    w.data["mid"] = dict(building=[Feature(shapely.box(i, 0, i + 1, 1), {}) for i in range(60)], segment=[])
    assert above.look(w) is None


def houses_on_a_lane():
    """A lane running north between two rows of houses, with nothing measured but the ground."""
    from photocopy import surface
    w = world()
    g = w.grids[0]
    rows = [shapely.box(s * 12 - 5, z, s * 12 + 5, z + 12) for s in (-1, 1) for z in range(-120, 120, 14)]
    flat = [np.zeros((q.n, q.n), np.float32) for q in w.grids]
    on = surface.rasterize([(p, 1) for p in rows], g, np.int32) > 0
    w.ground, w.top = flat, [np.where(on, 8, 0).astype(np.float32), flat[1]]
    fine = np.full((2 * g.n, 2 * g.n), surface.GRASS, np.uint8)
    road = np.abs(np.linspace(-g.half, g.half, 2 * g.n)) < 3
    fine[:, road] = surface.ASPHALT
    w.data.update(classes=[fine], views=[], footprints=[(p, 8.0, True) for p in rows], footprint_keys=[f"h{i}" for i in range(len(rows))],
                  near=dict(building=[Feature(p, dict(id=f"h{i}", **{"class": "house"})) for i, p in enumerate(rows)],
                            segment=[Feature(shapely.LineString([(0, -200), (0, 200)]), {"id": "s", "class": "residential", "subtype": "road"})]))
    w.look = 0.0
    return w


def test_a_careful_look_is_sent_where_it_pays(tmp_path):
    from photocopy import review
    w = houses_on_a_lane()
    see = review.seen(w, 0.0, 0.0, 1.65, 0.0)
    assert abs(sum(see.values()) - 1) < 1e-6 and see["sky"] > .1
    assert see["house.wall"] > see["house.roof"] > 0 and see["road.residential.surface"] > see["road.residential.width"] > 0
    w.data["dossier"] = {"house.wall": dossier.Fact("plaster", "counted", "a count", .5, {"plaster": .6, "stone": .4})._asdict(),
                       "house.wall_colour": dossier.Fact("white", "counted", "a count", .95, {"white": 1.0})._asdict()}
    order = [q["fact"] for q in review.rank(w)]
    assert order.index("house.wall") < order.index("house.wall_colour")
    w.data["told"] = {"house.wall": "stone"}
    assert "house.wall" not in [q["fact"] for q in review.rank(w)]  # what was told is not asked again
    text = review.sheet(w, tmp_path, ask=False)
    assert "touches" in text and (tmp_path / "review" / "look.md").read_text(encoding="utf-8").startswith("Where a look pays most")


def test_a_flower_set_by_hand_stands_where_it_was_put():
    from types import SimpleNamespace
    from photocopy import plants
    said = []
    w = SimpleNamespace(frame=geo.Frame(43.8, -110.56), height=lambda x, z: np.zeros(1), note=lambda *a: said.append(a), data=dict(trees=np.zeros((0, 12), np.float32), touches=[
        dict(plant="Musk thistle", at="43.8,-110.56", height=1.2), dict(plant="Artemisia tridentata", at="43.8001,-110.56"), dict(plant="Nowhere weed", at="43.8,-110.56")]))
    touches.green(w)
    assert len(w.data["touches_wrong"]) == 1 and len(w.data["trees"]) == 0 and "Carduus nutans" in said[0][3]
    got = plants.by_hand(w.data["set"], 8)
    assert [q["form"] for q in got["kinds"]] == ["thistle", "sage"] and got["kinds"][0]["colour"] and got["at"][0][3] == 1.2
    assert abs(got["at"][1][2] + 11.1) < .2


def test_a_flower_pointed_at_in_a_photo_stands_where_the_photo_has_it():
    from photocopy.camera import Camera
    c = Camera(1600, 1200, x=3.0, y=1.7, z=-2.0, yaw=250.0, pitch=-4.0, f=1270.0)
    said = [dict(plant="musk thistle", top=[.51, .69], away=1.8), dict(plant="musk thistle", top=[.4, .7], away=2, photo="another"), dict(plant="musk thistle", top=[.4, .7]),
            dict(plant="musk thistle", top=[.4, .98], away=9), dict(plant="nowhere weed", top=[.4, .7], away=2)]
    got, wrong = touches.in_front(said, "mine", c, lambda x, z: np.array([.1]))
    assert len(got) == 1 and len(wrong) == 3
    q, x, z, tall = got[0]
    px, _ = c.project(np.array([[x, .1 + tall, z]]))
    assert q.latin == "Carduus nutans" and abs(np.hypot(x - 3, z + 2) - 1.8) < .01 and np.allclose(px[0], [.51 * 1600, .69 * 1200], atol=.5)


def test_what_stands_further_off_is_told_by_its_foot():
    from photocopy.camera import Camera
    c = Camera(1600, 1200, x=3.0, y=6.0, z=-2.0, yaw=250.0, pitch=-4.0, f=1270.0)
    said = [dict(plant="log jam", foot=[.3, .55], height=1.8), dict(plant="driftwood", foot=[.3, .1]), dict(plant="driftwood", foot=[.3, 2])]
    got, wrong = touches.in_front(said, "mine", c, lambda x, z: -.5 + .001 * np.asarray(x))
    assert len(got) == 1 and "horizon" in wrong[0] and len(wrong) == 2
    q, x, z, tall = got[0]
    px, _ = c.project(np.array([[x, -.5 + .001 * x, z]]))
    assert q.form == "jam" and tall == 1.8 and np.allclose(px[0], [.3 * 1600, .55 * 1200], atol=1.5)


def test_a_tree_pointed_at_in_a_photo_is_as_tall_as_the_photo_has_it():
    from photocopy.camera import Camera
    c = Camera(1600, 1200, x=3.0, y=40.0, z=-2.0, yaw=250.0, pitch=-4.0, f=1270.0)
    trees = np.zeros((300, 12), np.float32)
    trees[:, [0, 2]] = np.random.default_rng(4).uniform(-150, 150, (300, 2))
    trees[:, 3], trees[:, 6:9] = 9, .07
    said = [dict(plant="Picea engelmannii", top=[.3, .55], away=100, crown=9), dict(plant="Picea engelmannii", top=[.3, .1], away=900), dict(plant="Picea engelmannii", top=[.3, .55]),
            dict(plant="musk thistle", top=[.51, .69], away=1.8), dict(plant="Picea engelmannii", top=[.3, .55], away=100, photo="another")]
    held = ["populus-tremuloides"]
    got, room, wrong = touches.trees_in(said, "mine", c, lambda x, z: np.array([2.0]), trees, held)
    assert len(got) == 1 and len(wrong) == 2 and got[0, 11] == 1 and "picea" in held[1] and got[0, 4] == 4.5
    px, _ = c.project(got[0:1, :3] + [[0, got[0, 3], 0]])
    assert np.allclose(px[0], [.3 * 1600, .55 * 1200], atol=.5)
    assert np.array_equal(room, np.hypot(trees[:, 0] - got[0, 0], trees[:, 2] - got[0, 2]) < 2.7)
    assert not [w for w in touches.in_front(said, "mine", c, lambda x, z: np.array([.1]))[1] if "library" in w]


def test_a_heap_of_driftwood_put_by_hand_takes_the_place_of_the_bushes_the_laser_met():
    from photocopy import flora, plants
    from photocopy.raster import Grid
    low = np.full((200, 200), 40, np.uint8)
    low[:, 110] = 255  # and leaves what is built
    grid = Grid(100.0, 200)
    plants.clear_of_wood(low, grid, [(flora.by_name("log jam"), 4.0, -20.0, 2.0), (flora.by_name("musk thistle"), -40.0, 40.0, 1.2)])
    at = lambda x, z: low[int(z + 100), int(x + 100)]
    assert at(4, -20) == at(0, -20) == at(4, -17) == 251 and at(4, -30) == at(-4, -20) == at(-40, 40) == 40 and at(10, -20) == 255
