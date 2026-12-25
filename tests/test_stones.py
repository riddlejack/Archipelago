"""The rock library, and which of its kinds a place is given."""

import json
from datetime import datetime
from types import SimpleNamespace

import numpy as np
from PIL import Image

from photocopy import dossier, library, stones
from photocopy.almanac import rock


def test_every_kind_is_whole():
    pack = library.surfaces("stone")
    assert [k["id"] for k in pack["kinds"]] and {k["id"] for k in pack["kinds"]} == set(stones.KINDS)
    for k in pack["kinds"]:
        metres = [z["metres"] for z in k["sizes"]]
        assert metres == sorted(metres, reverse=True) and metres[-1] < 1 < metres[0]
        for z in k["sizes"]:
            assert Image.open(library.HOME / "stone" / z["files"]["colour"]).size == (1024, 1024)
            relief = Image.open(library.HOME / "stone" / z["files"]["relief"])
            assert relief.size == (1024, 3072)
            assert 0 < z["level"] < 1 and 0 < z["depth"] < z["metres"] / 4


def test_whoever_scanned_it_is_thanked():
    said = (library.HOME.parents[1] / "CREDITS.md").read_text()
    for k in library.surfaces("stone")["kinds"]:
        for z in k["sizes"]:
            for name in z["of"].removeprefix("Poly Haven, ").split(", "):
                assert f"polyhaven.com/a/{name})" in said, name


def test_a_maps_words_find_their_kind():
    for words, kind in {"Half Dome Granodiorite": "granite", "Port Campbell Limestone": "limestone", "Coconino Sandstone": "sandstone", "Tertiary basic extrusive rocks, basalt": "basalt", "Dachstein limestone": "karst", "mica schist": "slate", "Zumaia flysch": "turbidite"}.items():
        assert stones.named(words) == kind, words
    assert stones.named("open water") is None


def place(lat, lon, colour, bedded, notes, **told):
    known = dict(kinds={None: 1}, sure=0) if "rock" in told else rock.at(lat, lon)  # (which would ask the network)
    facts = {"rock": dossier.Fact(value=next(iter(known["kinds"])), how="counted", sure=known["sure"], source="GLiM", shares=known["kinds"])} | told
    return SimpleNamespace(frame=SimpleNamespace(lat=lat, lon=lon), note=lambda *a: notes.append(a), fact=facts.get, data=dict(cliffs=[(None, None, np.full((50, 3), colour, np.float32), None, None)], rock=SimpleNamespace(bedded=bedded)))


def test_map_colour_and_beds_together_tell_the_rock(monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])  # the world map alone
    for kind, *seen in (("granite", 37.7325, -119.6365, (.235, .231, .216), 0), ("limestone", -38.6656, 143.105, (.275, .202, .114), .4), ("karst", 47.56, 13.65, (.30, .30, .28), .2),
                        ("gneiss", 67.9324, 13.088, (.168, .144, .093), 0), ("basalt", 63.529, -19.513, (.133, .162, .133), .7)):
        assert stones.choose(place(*seen, []))[0] == kind


def test_soft_limestone_lies_low_and_hard_limestone_stands_in_mountains(monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])
    grid = SimpleNamespace(half=5000., cell=50.)
    for tall, kind in ((90., "limestone"), (1500., "karst")):
        w = place(-38.6656, 143.105, (.331, .294, .202), .4, [])
        w.grids, w.origin_elevation, w.ground = [grid], 5., [np.linspace(0, tall, 200)[None].repeat(200, 0)]
        assert stones.choose(w)[0] == kind


def test_a_stair_of_flat_beds_is_not_karst(monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])
    w = place(36.0591, -112.1093, (.30, .27, .22), 1., [])
    assert stones.choose(w)[0] == "karst"
    w.data["column"] = dict(beds=[1])
    assert stones.choose(w)[0] != "karst"


def test_a_wall_hardly_seen_has_its_rocks_colour(monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])
    assert max(stones.usual(place(63.529, -19.513, (.2, .2, .19), .6, []), (.2, .2, .19), .6)) < .14


def test_a_world_with_cliffs_is_lent_its_rock(tmp_path, monkeypatch):
    monkeypatch.setattr(rock, "named", lambda *a: [])
    notes = []
    w, doc = place(63.529, -19.513, (.06, .06, .055), .2, notes), dict(cliffs=dict(tiles=[]))
    size = stones.lend(w, doc, tmp_path)
    assert doc["cliffs"]["kind"] == "basalt" == doc["materials"]["list"][0]["id"]
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir()) < 4e6
    assert all((tmp_path / f).exists() for z in doc["materials"]["list"][0]["sizes"] for f in z["files"].values())
    assert notes[0][1] == "inferred" and json.dumps(doc)
    w, doc = place(44.1, 9.73, (.14, .14, .14), .2, notes, rock=dossier.Fact(value="slate", how="told", sure=.95, source="a map")), dict(cliffs=dict(tiles=[]))
    stones.lend(w, doc, tmp_path)
    assert doc["cliffs"]["kind"] == "slate" and notes[1][1] == "surveyed"
    assert doc["cliffs"]["nature"]["bed"] < .2 and doc["cliffs"]["nature"]["pole"][1] < .8  # thin, and standing on edge
    assert stones.lend(w, {}, tmp_path) == 0


def test_moss_grows_where_it_rains_most_days(tmp_path):
    def at(wet, warm):
        f = {"climate.wet": wet, "climate.warm": warm}
        return stones.grown(SimpleNamespace(fact=lambda q: dossier.Fact(value=f[q], how="surveyed", sure=.9, source="weather") if q in f else None))
    assert at(.62, 5) > .9 and at(.2, 16) == 0 and at(.6, 27) < at(.6, 9)
    assert stones.grown(SimpleNamespace(fact=lambda q: None)) == 0
    pack = library.surfaces("growth")
    assert [k["id"] for k in pack["kinds"]] == ["moss"] and sum((library.HOME / "growth" / f).stat().st_size for z in pack["kinds"][0]["sizes"] for f in z["files"].values()) < 4e6


def test_beds_that_stand_on_end():
    """Told to dip steeply, the pile of beds is crossed by walking, not by climbing."""
    from photocopy import cliffs
    rock = cliffs.Rock(3, .8)
    rock.sway = lambda x, y, z: 0 * x
    n = 400
    way, still = np.linspace(0, 60, n), np.zeros(n)
    crossed = lambda x, y, z: len(set(rock.bed(*rock.laid(x, y, z))[0].tolist()))
    level = crossed(still, way, still), crossed(way, still, still)
    rock.stand(85, 90)  # down to the east
    on_end = crossed(still, way, still), crossed(way, still, still)
    assert level[0] > 4 * level[1] and on_end[1] > 4 * on_end[0]
    x, y, z = rock.laid(way, still, still)
    assert np.allclose(np.hypot(np.hypot(x, y), z), way)


def test_how_much_moss_is_read_off_the_green_seen_from_above():
    from photocopy import cliffs, surface
    rock, moss = np.array([.107, .101, .085]), np.array([.059, .077, .016])
    def seen(share):
        c = np.broadcast_to(rock * (1 - share) + moss * share, (64, 64, 3)).copy()
        w = SimpleNamespace(frame=SimpleNamespace(lat=63.5, lon=-19.5), when=datetime(2025, 7, 15), grids=[SimpleNamespace(n=64, cell=8.)], data=dict(cliff=[np.ones((64, 64), bool)], colours=[c], classes=[np.full((64, 64), surface.GRASS)]))
        cliffs._mountain(w, 0)
        return w.data["rock_grown"]
    assert seen(0) == 0 and .55 < seen(.75) < .9 and seen(1) > .95 and seen(.3) < .2


def test_moss_is_brown_in_spring_and_green_in_summer():
    def at(month):
        return stones.mossy(SimpleNamespace(frame=SimpleNamespace(lat=63.53, lon=-19.51), origin_elevation=20., when=datetime(2025, month, 15)))
    spring, summer = at(3), at(7)
    assert spring[1][0] > spring[1][1]
    assert summer[1][1] > summer[1][0]


def test_no_moss_within_the_spray_of_the_sea():
    """A sea cliff is bare however much it rains; the same wall inland is not."""
    f = {"climate.wet": .6, "climate.warm": 10}
    fact = lambda q: dossier.Fact(value=f[q], how="surveyed", sure=.9, source="weather") if q in f else None
    n = 200
    sea, face = np.zeros((n, n), bool), np.zeros((n, n), bool)
    face[:, 60:63] = True
    inland = SimpleNamespace(fact=fact, grids={0: SimpleNamespace(cell=2., n=n)}, data=dict(cliff={0: face}, sea={0: sea}))
    shore = SimpleNamespace(fact=fact, grids=inland.grids, data=dict(cliff={0: face}, sea={0: np.arange(n)[None, :].repeat(n, 0) < 50}))
    assert stones.grown(inland) > .8
    assert stones.grown(shore) <= .15


def test_no_sheet_of_rock_lies_on_level_ground():
    """Behind its brink the skin of a wall goes under; the wall itself stays as it is."""
    from photocopy import cliffs
    from photocopy.raster import Grid
    g = Grid(32, 64)
    x, z = g.centres()
    ground, steep = np.where(x < 0, 20.0, 0.0).astype(np.float32), (np.abs(x) < 2).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[ground], data=dict(under={0: ground}, cliff_steep={0: steep}))
    flat = np.array([[-20, 20.1, 0], [-18, 20.1, 0], [-18, 20.1, 2], [-20, 20.1, 2]], float)
    wall = np.array([[0, 5, 0], [0, 5, 2], [0, 8, 2], [0, 8, 0]], float)
    N = np.repeat([[0, 1.0, 0], [1.0, 0, 0]], 4, 0)
    at, _, _, _, Q = cliffs._tucked(w, (np.vstack([flat, wall]), N, np.zeros((8, 3)), np.zeros((8, 2)), np.arange(8).reshape(2, 4)))
    assert len(Q) == 1 and np.allclose(at, wall)


def test_moss_on_a_wall_is_told_from_midsummer(monkeypatch):
    """In September the grass on a wall has turned and the moss beside it has not: the visit's own picture is measured against one of July."""
    from photocopy import cliffs, surface
    from photocopy.sources import imagery
    leaf = lambda green: np.tile(np.array([.10, .10 * green, .06], np.float32), (64, 64, 1))
    asked = []

    def seen(month, wet=.6, then=1.5):
        monkeypatch.setattr(imagery, "reflectance", lambda frame, grid, m, year: asked.append(m) or (leaf(then), []))
        w = SimpleNamespace(frame=SimpleNamespace(lat=63.5, lon=-19.5), when=datetime(2025, month, 6), grids=[SimpleNamespace(n=64, cell=8., half=256.)], ground=[np.zeros((64, 64), np.float32)],
                            fact=lambda q: SimpleNamespace(value=wet), data=dict(cliff=[np.ones((64, 64), bool)], colours=[leaf(1.06)], sats=[leaf(1.2)], covers=[None], classes=[np.full((64, 64), surface.GRASS)]))
        cliffs._mountain(w, 0)
        return w.data["rock_grown"]
    summer = seen(7)
    assert not asked and summer < .15          # as it is seen in July, so it is
    assert seen(9) > .6 and asked == [7]       # the wall was greener in July by as much as moss makes it
    assert seen(9, then=1.2) == summer         # and one that was as bare then is bare
    assert seen(9, wet=.1) == summer and asked == [7, 7]  # in a desert nothing is asked


def test_the_ground_follows_a_wall_out_to_its_brink():
    """The survey slopes down for six metres where the wall, seen from the side, has level clifftop."""
    from photocopy import cliffs, surface
    from photocopy.raster import Grid
    g = Grid(48, 96)
    x, z = g.centres()
    ground = np.interp(x, [-6, 0, 8], [20, 17, -20]).astype(np.float32)
    steep = (np.abs(x - 3) < 5).astype(np.float32)
    X, Z = (q.ravel() for q in np.meshgrid(np.arange(-12, 0, .5), np.arange(-40, 40, .5)))
    top = np.column_stack([X, np.full(len(X), 20.2), Z])
    grass = np.where(steep > 0, surface.ROCK, surface.GRASS)
    w = SimpleNamespace(grids=[g], ground=[ground], note=lambda *a: None, data=dict(under={0: ground.copy()}, cliff={0: steep > 0}, cliff_steep={0: steep}, classes=[grass], colours=[np.zeros((96, 96, 3), np.float32)]))
    cliffs._follow(w, [(top, np.tile([0, 1.0, 0], (len(top), 1)))])
    on = (np.abs(z) < 30)
    assert np.all(w.ground[0][on & (x > -4) & (x < -2)] > 20) and np.allclose(w.ground[0][on & (x > 3)], ground[on & (x > 3)])
    assert np.all(w.data["classes"][0][on & (x > -2) & (x < -1.2)] == surface.GRASS)


def test_loose_stone_takes_the_colour_of_the_bare_wall_and_not_of_what_grows_on_it():
    from photocopy import cliffs
    up, out = [0., 1., 0.], [1., 0., 0.]
    N = np.array([out] * 500 + [up] * 900 + [out] * 300)
    C = np.array([[.3, .24, .16]] * 500 + [[.6, .6, .6]] * 900 + [[.05, .12, .03]] * 300)
    assert cliffs.shown([(None, N, C, None, None)]) == [.3, .24, .16]
    assert cliffs.shown([(None, N[500:], C[500:], None, None)]) is None


def test_a_shaded_wall_is_not_slate_for_being_dark():
    told = dict(rock=dossier.Fact(value="sandstone", how="mapped", sure=.6, source="a map", shares=dict(sandstone=.55, conglomerate=.26, slate=.17)))
    assert stones.choose(place(-33.7325, 150.312, (.06, .058, .055), .2, [], **told))[0] == "sandstone"


def test_a_map_of_broad_words_leaves_room_for_the_other(monkeypatch):
    monkeypatch.setattr(rock, "classes", lambda *a: {"acid plutonic": 1.0})
    monkeypatch.setattr(rock, "named", lambda *a: [dict(name="", age="", lith="sedimentary and volcaniclastic", about="")])
    assert next(iter(rock.at(-21.8, 15.2)["kinds"])) == "granite"
    monkeypatch.setattr(rock, "named", lambda *a: [dict(name="", age="", lith="rhyolite tuff", about="")])
    assert next(iter(rock.at(-21.8, 15.2)["kinds"])) == "tuff"
    assert "basalt" not in rock.read_words("volcaniclastic")


def test_shale_lies_as_it_was_laid_and_slate_stands_on_edge():
    assert stones.nature("slate", folded=False)["pole"][1] > .99 and stones.nature("slate")["pole"][1] < .7
    assert stones.FOLDED.search("Damara Supergroup: metasedimentary schist") and not stones.FOLDED.search("mudstone, siltstone, sandstone")


def test_a_wall_seen_far_too_dark_was_seen_in_its_shade():
    from types import SimpleNamespace as S
    from photocopy import cliffs
    w = lambda kind, wet=.3: S(fact=lambda k: {"rock": S(value=kind, shares={kind: 1.}), "climate.wet": S(value=wet)}.get(k))
    times, much = cliffs._shaded(w("sandstone"), .06, 0.)
    assert .13 < .06 * times < .29 and much > .6, "ocher sandstone is never as black as coal"
    assert cliffs._shaded(w("sandstone"), .2, 0.) == (1., 0.) and cliffs._shaded(w("basalt"), .06, 0.)[0] == 1, "stained sandstone and lava are as dark as they were seen"
    assert 1 < cliffs._shaded(w("sandstone", .6), .06, 0.)[0] < times, "and lichens are dark where it rains on most days"


def test_red_rock_that_lay_in_shade_gets_its_hue_back():
    from types import SimpleNamespace as S
    from photocopy import cliffs, surface
    c = np.full((4, 4, 3), (.35, .19, .09), np.float32)
    c[0], c[1] = (.07, .075, .072), (.30, .29, .28)  # slate gray and dark: the sky's light. As pale as the rest and gray: another stone
    k = np.full((4, 4), surface.ROCK)
    k[:, 3] = surface.GRASS
    cliffs._out_of_shade(S(data=dict(tint=np.array([.35, .19, .09]), colours=[c], classes=[k])))
    assert c[0, 0, 0] / c[0, 0, 2] > 3 and .1 < c[0, 0, 0] < .3
    assert np.allclose(c[1, 0], (.30, .29, .28)) and np.allclose(c[0, 3], (.07, .075, .072)) and np.allclose(c[2, 0], (.35, .19, .09))


def test_the_walls_one_stands_before_say_how_green_they_are():
    from photocopy import cliffs, surface
    from photocopy.raster import Grid
    grids = [Grid(64, 128), Grid(1024, 256)]
    def near(green, share=1., trees=False):
        x, z = grids[0].centres()
        face = [np.broadcast_to(np.abs(x) < 20 * share, (128, 128)), np.zeros((256, 256), bool)]
        w = SimpleNamespace(frame=SimpleNamespace(lat=63.5, lon=-19.5), when=datetime(2025, 7, 15), grids=grids, fact=lambda q: None, data=dict(cliff=face, sats=[np.tile(np.array([.06, .06 * green, .04]), (g.n, g.n, 1)) for g in grids],
                            classes=[np.full((g.n, g.n), surface.ROCK) for g in grids], covers=[np.full((g.n, g.n), 10 if trees else 60) for g in grids]))
        return cliffs._near_green(w)
    assert near(1.) == 0 and near(1.13) < .1 and .6 < near(1.45) < .8  # Creux du Van, the Quiraing, Seljalandsfoss
    assert near(1.45, share=.3) is None and near(1.45, trees=True) is None  # too little of it, or a wood on its ledges
