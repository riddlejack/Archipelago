"""Fences and garden walls: what they are made of, where they leave a gap, and how they stand."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import facades, fences, kit as K, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def _line(kind, line, tags=None, **props):
    return Feature(shapely.LineString(line), {"class": kind, "id": str(line), "source_tags": tags or {}, **props})


def _world(*things, buildings=(), roads=(), scan=None, lat=54.5, lon=-3.3, cc="GB", **data):
    notes = []
    return SimpleNamespace(data=dict(near=dict(infrastructure=list(things), building=list(buildings), segment=list(roads)), scans=[scan], **data), grids=[Grid(128., 256)], place={"cc": cc},
                           frame=SimpleNamespace(lat=lat, lon=lon), origin_elevation=100., notes=notes, note=lambda *a: notes.append(a), height=lambda x, z: np.asarray(x) * .1)


ROAD = Feature(shapely.LineString([(0, -50), (0, 50)]), {"class": "residential", "subtype": "road"})


@pytest.mark.parametrize("kind,tags,open_,want", [
    ("fence", {"fence_type": "barbed_wire"}, True, "wire"), ("fence", {"fence_type": "split_rail"}, False, "rails"), ("fence", {"fence_type": "wood"}, False, "boards"),
    ("fence", {"fence_type": "wood"}, True, "rails"), ("wall", {"wall": "dry_stone"}, True, "drystone"), ("wall", {"material": "brick"}, False, "brick"),
    ("fence", {"material": "brick"}, False, None), ("wall", {"material": "wood"}, False, None), ("fence", {}, True, None), ("wall", {"fence_type": "glass"}, False, "glass"), ("wall", {"wall": "a word nobody knows"}, True, None)])
def test_what_the_map_says_one_is_made_of(kind, tags, open_, want):
    assert fences.said(_line(kind, [(0, 0), (9, 0)], tags), open_) == want


def test_every_region_has_its_custom_and_every_sort_its_height():
    assert set(fences.HABIT) == {q.rstrip("+") for q in facades.MIX}
    for a, b, c, d in [*fences.HABIT.values(), fences.PLAIN]:
        assert not {a, b} & set(fences.WALLS) and {c, d} <= set(fences.WALLS)
    assert set(fences.SAID.values()) <= set(fences.TALL) and set(fences.WALLS) == set(fences.THICK) == set(fences.LID) and set(fences.STEP) | set(fences.WALLS) == set(fences.TALL)


def test_an_unnamed_one_is_like_its_neighbours_or_as_the_country_has_it():
    unnamed, iron = _line("fence", [(0, 0), (9, 0)]), _line("fence", [(0, 0), (9, 0)], {"fence_type": "railing"})
    assert fences.usual([(unnamed, True, 80.)], "britain")[False, True] == "netting"
    assert fences.usual([(unnamed, True, 80.), (iron, True, 90.)], "britain")[False, True] == "iron"
    assert fences.usual([(unnamed, True, 80.), (iron, True, 9.)], "britain")[False, True] == "netting"  # one short railing is no custom


def test_a_road_goes_through_and_a_house_stands_in_the_way():
    w = _world(_line("fence", [(-60, 0), (60, 0)]), buildings=[Feature(shapely.box(20, -5, 30, 5), {})], roads=[ROAD])
    left = shapely.MultiLineString([p for _, p in fences.lines(w)])
    assert not left.intersects(shapely.box(20.1, -1, 29.9, 1)) and left.distance(shapely.Point(0, 0)) > 1.5
    assert len(left.geoms) == 3 and 90 < left.length < 108


def test_none_is_drawn_over_a_railing_or_a_wall_that_stands_already():
    line = [(-30, 0), (30, 0)]
    assert not fences.lines(_world(_line("wall", line), drywalls=[np.array([(-40., 0, 1), (40, 0, 1)])]))
    assert not fences.lines(_world(_line("fence", line), embanked=[(np.array([(-40., 0), (40, 0)]),)]))
    assert fences.lines(_world(_line("fence", line)))


def test_a_wall_the_map_draws_along_a_bridge_is_the_bridges_own_parapet():
    deck = type("Deck", (), {"outline": shapely.box(-30, -8, 30, 8)})()
    line = [(-30, 8.2), (30, 8.2)]
    assert fences.lines(_world(_line("wall", line)))
    assert not fences.lines(_world(_line("wall", line), bridges=[deck]))
    told = {"told_land": [shapely.box(-50, -20, 50, 20)]}  # a place file that tells the land tells its walls; a railing on it is still the map's to say
    assert not fences.lines(_world(_line("wall", line), **told)) and fences.lines(_world(_line("fence", line), **told))


def test_posts_stand_at_ends_and_bends_and_no_further_apart_than_told():
    p = fences.posts(np.array([(0., 0), (10, 0), (10, 7)]), 3.)
    gap = np.hypot(*np.diff(p, axis=0).T)
    assert gap.max() < 3.5 and gap.min() > 1.5
    assert [10, 0] in p.tolist() and p[0].tolist() == [0, 0] and p[-1].tolist() == [10, 7]


def test_heights_are_the_maps_or_the_lasers():
    line = [(-30, 0), (30, 0)]
    scan = SimpleNamespace(roof=np.zeros((256, 256)), ground=np.zeros((256, 256)), surface=np.full((256, 256), 1.9))
    high = lambda *a, **k: fences.plan(_world(*a, **k))[0]["high"]
    assert high(_line("wall", line, height="2.5"), scan=scan) == 2.5
    assert high(_line("wall", line), scan=scan) == pytest.approx(1.9)
    assert abs(high(_line("wall", line)) - fences.TALL["drystone"]) < .1


def test_walls_are_raised_with_the_houses_and_the_rest_is_a_kit():
    w = _world(_line("wall", [(-60, 0), (60, 0)]), _line("fence", [(-60, 20), (60, 20)], {"fence_type": "barbed_wire"}), _line("fence", [(-60, 40), (60, 40)], {"fence_type": "close_boarded"}))
    walls = list(fences.things(w))
    assert len(walls) > 1 and all(shape.is_valid for shape, _ in walls)
    assert [t["ends"] for _, t in walls][0][0] and [t["ends"] for _, t in walls][-1][1] and sum(sum(t["ends"]) for _, t in walls) == 2
    assert sum(shape.area for shape, _ in walls) == pytest.approx(120 * fences.THICK["drystone"], rel=.02)
    out = K.Kit({})
    fences.stand(w, out)
    assert w.data["fences"] is not None and len(w.notes) == 1
    assert "120 m dry stone" in w.notes[0][3] and "120 m wire" in w.notes[0][3] and "120 m boards" in w.notes[0][3]


def test_a_wall_follows_the_slope_with_its_top_above_the_ground():
    q = fences.plan(_world(_line("wall", [(-60, 0), (60, 0)])))[0]
    assert (q["top"] - q["foot"] > .5).all() and q["foot"][-1] - q["foot"][0] == pytest.approx(12)


def test_a_place_without_any_has_none_and_says_nothing():
    w = _world()
    fences.stand(w, K.Kit({}))
    assert w.data["fences"] is None and not w.notes and not list(fences.things(w))


def test_the_pieces_of_one_wall_are_of_one_colour():
    for tags in ({"wall": "brick"}, {"wall": "dry_stone"}, {"material": "concrete"}, {"material": "plaster"}):
        looks = [fences.look(t, "italy", facades.FAMILIES["shed"]) for _, t in fences.things(_world(_line("wall", [(-100, 0), (100, 0)], tags)))]
        assert len(looks) > 2 and len({(f.walls, f.trim, f.skin) for f in looks}) == 1 and len(looks[0].walls) == 1


def test_on_a_square_a_wooden_fence_is_a_low_barrier():
    homes = [Feature(shapely.box(x, 12, x + 6, 20), {"class": "house"}) for x in range(-50, 40, 9)]
    told, untold, roof = (_line("fence", [(-20, z), (20, z)], t) for z, t in ((0, {"fence_type": "wood"}), (4, {}), (6, {"location": "rooftop"})))
    seen = {}
    for ground in (surface.PAVING, surface.GRASS):
        seen[ground] = fences.plan(_world(told, untold, roof, buildings=homes, classes=[np.full((512, 512), ground, np.uint8)]))
    square, garden = seen.values()
    assert [q["sort"] for q in square] == ["rails", "iron"] and all(q["high"] < 1.1 for q in square)  # (and what stands on a roof is not down here)
    assert [q["sort"] for q in garden] == ["boards", "boards"] and all(q["high"] > 1.5 for q in garden)


def test_no_wall_climbs_a_cliff():
    p = np.column_stack([np.arange(0, 32, 1.6), np.zeros(20)])
    y = np.interp(p[:, 0], [0, 12, 18, 40], [0, 2, 20, 24])
    a, b = fences._stands(p, y)
    assert p[a.stop - 1, 0] <= 12.9 and p[b.start, 0] >= 17.5 and b.stop == 20
    assert fences._stands(p, np.zeros(20)) == [slice(0, 20)]
    assert fences._stands(p[:2], np.zeros(2)) == [slice(0, 2)]  # a short one on level ground stays


def test_a_wall_beside_a_monuments_paving_is_of_its_stone():
    paved = [{"geom": shapely.box(-50, 5, 50, 12), "colour": "#8c5446", "laid": "stone"}]
    told = lambda **q: [t for _, t in fences.things(_world(_line("wall", [(-40, 0), (40, 0)]), cc="IN", lat=27., lon=78., **q))]
    beside, alone = told(grounds=paved), told()
    assert beside and all(t["stone"] == "#8c5446" and t["sort"] == "stone" for t in beside) and not any("stone" in t for t in alone)
    F = facades.FAMILIES["shed"]
    assert fences.look(beside[0], "s_asia", F).skin == facades.ASHLAR and fences.look(alone[0], "s_asia", F).skin != facades.ASHLAR
