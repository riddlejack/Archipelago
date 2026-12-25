"""A made-up subdivision: a street with houses in gardens, a court that ends in a circle, and what lies between kerb and front door."""
import math
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import bundle, paving, squares, suburb, surface, trees
from photocopy.raster import Grid
from photocopy.sources.overture import Feature


def way(points, c="residential", **props):
    return Feature(shapely.LineString(points), {"subtype": "road", "class": c, **props})


def home(x, z, wide=16, deep=11, **props):
    return Feature(shapely.box(x - wide / 2, z - deep / 2, x + wide / 2, z + deep / 2), props)


def place(cc="US", back=20.0, gap=26.0, extra=(), wide=16):
    """A street from west to east, and off its middle a court to the south that ends after eighty metres."""
    segments = [way([(-110, 0), (0, 0)], names={"primary": "Elm Street"}), way([(0, 0), (110, 0)], names={"primary": "Elm Street"}), way([(0, 0), (0, 80)], names={"primary": "Elm Court"})]
    homes = [home(x, s * back, wide) for x in np.arange(-100, 101, gap) for s in (-1, 1) if s < 0 or abs(x) > 14]
    homes += [home(s * 24, z, 11, 14) for s in (-1, 1) for z in (44, 62, 84)] + [home(0, 104, 14, 11)]
    homes = [h for i, h in enumerate(homes) if not any(h.geom.distance(o.geom) < 1 for o in homes[:i])]
    g = Grid(120, 240)
    w = SimpleNamespace(place={"cc": cc}, grids=[g], ground=[np.zeros((g.n, g.n), np.float32)], receipt=[], note=lambda *a: None,
                        data={"near": {"segment": segments + list(extra), "building": homes, "infrastructure": []}, "mid": {}, "scans": [None]})
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(x), np.atleast_1d(z))
    return w


def kerb(w):
    return np.concatenate([w.data["kerbs"][f:f + n] for f, n, *_ in w.data["kerb_runs"]])


def test_grass_lies_between_kerb_and_sidewalk():
    w = place()
    paving.lay(w)
    k = kerb(w)
    assert (k[:, 7] == suburb.KERB).all() and k[:, 4].max() < .25  # the kerb alone
    walks = shapely.union_all(w.data["walks"])
    for z in (-1, 1):  # half the street, then grass, then concrete, then grass again
        half = surface.width_of(w.data["near"]["segment"][0]) / 2
        at = lambda off: walks.contains(shapely.Point(-62.0, z * (half + off)))
        assert [at(o) for o in (.5, 1.5, 2.6, 4.2)] == [False, False, True, False]
    grass = shapely.union_all([g for g, kind in w.data["laid"] if kind == surface.GRASS])
    assert grass.contains(shapely.Point(-62.0, half + 1))


def test_the_ground_behind_the_kerb_is_as_high_as_the_kerb_and_the_street_is_not():
    w = place()
    paving.lay(w)
    y = lambda x, z: float(w.height(x, z)[0])
    assert abs(y(-62, 0)) < .02
    assert .1 < y(-62, 6.5) < .25 and .1 < y(-62, 7.2) < .28
    assert abs(y(-62, 14)) < .03  # the garden comes down again to where it was


def test_past_a_kerbs_end_the_ground_goes_on_climbing_with_the_street():
    """Held at the height of the kerb's last stone for sixteen metres, a lawn stood 70 cm over the lane beside it (Bloomington)."""
    g = Grid(60, 120)
    x, _ = g.centres()
    w = SimpleNamespace(grids=[g], ground=[(-.06 * x).astype(np.float32)], data={"near": {"segment": []}})
    w.height = lambda a, b: g.sample(w.ground[0], np.atleast_1d(a), np.atleast_1d(b))
    k = np.zeros((41, 11), np.float32)
    k[:, 0], k[:, 3], k[:, 4], k[:, 5], k[:, 7], k[:, 10] = np.linspace(-40, 0, 41), 1, .2, .14, suburb.KERB, .14
    suburb.raise_(w, k)
    y = lambda a, b: float(w.height(a, b)[0]) + .06 * a
    assert .08 < y(-20, 1.5) < .25 and .05 < y(1.5, 1.5) < .4  # behind it, and as far past it as a drive is broad
    assert max(abs(y(a, b)) for a in (5.5, 9, 14) for b in (1.5, 3)) < .02


def test_a_dead_end_widens_to_a_circle_that_the_kerb_goes_round():
    w = place()
    paving.lay(w)
    assert len(w.data["bulbs"]) == 1
    r = np.sqrt(w.data["bulbs"][0].area / np.pi)
    assert 8 < r <= 15
    k = kerb(w)
    d = np.hypot(k[:, 0], k[:, 1] - 80)
    assert abs(d[k[:, 1] > 82].min() - r) < .3
    assert w.data["corners"].contains(shapely.Point(r - 1, 80))  # and there is tar in it


def test_no_tree_stands_in_a_dead_ends_circle():
    w = place()
    suburb.find(w)
    b = w.data["bulbs"][0]
    c, r = b.centroid, math.sqrt(b.area / math.pi)
    T = np.array([[c.x, c.y + .5, 9, 3], [c.x, c.y + r - .4, 9, 3], [c.x, c.y + r + 4, 9, 3]])
    T = trees.off_road(T, np.ones(3, bool), suburb.kept_clear(w))
    assert T[0, 3] == 0 and T[1, 3] == 3 and math.dist(T[1, :2], (c.x, c.y)) > r + .4


def test_every_house_has_a_drive_and_the_kerb_is_let_down_before_it():
    w = place()
    paving.lay(w)
    drives = w.data["drives"]
    assert len(drives) >= .7 * len(w.data["near"]["building"])
    k, homes = kerb(w), shapely.union_all([f.geom for f in w.data["near"]["building"]])
    for shape, tar, start, d, wide, run in drives:
        assert shape.distance(homes) < .5 and shape.intersection(homes).area < .1
        end = start + d * run
        near = k[np.hypot(*(k[:, :2] - end).T) < 1]
        assert len(near) and near[:, 5].max() < .06
    told = bundle.suburb.told(w)
    assert len(told["mouths"]) == len(drives) and told["cars"]


@pytest.mark.parametrize("what", [dict(cc="FR"), dict(back=13.0), dict(gap=17.2)])
def test_other_streets_keep_their_pavements(what):
    """Elsewhere in the world, where houses stand at the pavement, and where they stand in a row."""
    w = place(**what)
    paving.lay(w)
    k = kerb(w)
    k = k[(abs(k[:, 1]) < 8) & (abs(k[:, 0]) > 20)]
    assert (k[:, 7] != suburb.KERB).all() and k[:, 4].max() > .9


def test_the_maps_own_sidewalks_say_how_broad_the_strip_is():
    side = [way([(-110, z), (110, z)], "footway", subclass="sidewalk") for z in (-9.0,)] + [way([(-110, 9), (-9, 9)], "footway"), way([(9, 9), (110, 9)], "footway")]
    w = place(extra=side)
    paving.lay(w)
    assert not any(s.props.get("guess") for s in w.data["near"]["segment"])
    walks = shapely.union_all(w.data["walks"])
    assert walks.contains(shapely.Point(-62.0, 9)) and walks.contains(shapely.Point(-62.0, -9)) and not walks.contains(shapely.Point(-62.0, 7))


def test_laying_it_twice_changes_nothing():
    w = place()
    paving.lay(w)
    n = len(w.data["near"]["segment"]), len(w.data["drives"])
    paving.lay(w)
    assert (len(w.data["near"]["segment"]), len(w.data["drives"])) == n


def grid(n=7, step=90):
    c = (np.arange(n) - n // 2) * step
    return [way([(a, z), (b, z)]) for z in c for a, b in zip(c, c[1:])] + [way([(x, a), (x, b)]) for x in c for a, b in zip(c, c[1:])]


def courts(n=6, step=90):
    c = (np.arange(n) - n // 2) * step
    main = [way([(a, 0), (b, 0)]) for a, b in zip(c, c[1:])]
    return main + [way([(x, 0), (x + 8, s * 30), (x + 2, s * 70)]) for i, x in enumerate(c[1:-1]) for s in ((-1) ** i,)]


def test_wires_are_buried_where_streets_end_in_courts_and_hang_where_they_make_a_grid():
    for streets, buried in ((grid(), False), (courts(), True)):
        w = place()
        w.data["near"]["segment"] = streets
        suburb._wires(w, streets)
        inner = [s for s in streets if abs(s.geom.centroid.x) < 120 and abs(s.geom.centroid.y) < 120]
        assert all((s.props.get("wires") is False) == buried for s in inner)
    # poles that somebody has mapped say more than any plan
    streets = courts()
    w = place()
    w.data["near"].update(segment=streets, infrastructure=[Feature(shapely.Point(x, 6), {"class": "power_pole"}) for x in (-60, -20, 20, 60)])
    suburb._wires(w, streets)
    assert streets[2].props.get("wires") is None


def test_houses_beside_a_leafy_street_make_it_a_towns():
    w = place()
    for s in w.data["near"]["segment"]:
        s.props.update(country=True, apart=True)
    far = way([(-110, 100), (-60, 118)], country=True, apart=True)
    w.data["near"]["segment"].append(far)
    assert suburb.housed(w) == 3
    assert not any(s.props["country"] for s in w.data["near"]["segment"][:3]) and far.props["country"]


def test_a_garage_is_a_wall_of_its_own_where_the_drive_comes_to_it():
    from photocopy import buildings
    told = [9.0, 0.0, 0.0, 1.0, 5.2]  # the drive meets a wall that runs east along z = 0 and looks south
    assert buildings._garage(told, (0, 0), (1, 0), 12.0) == (pytest.approx(6.05), 12.0)
    assert buildings._garage(told, (0, 0), (1, 0), 20.0) == (pytest.approx(6.05), pytest.approx(11.95))
    assert buildings._garage(told, (20, 0), (-1, 0), 20.0) is None  # the wall that looks away
    assert buildings._garage(told, (0, 4), (1, 0), 20.0) is None and buildings._garage(None, (0, 0), (1, 0), 12.0) is None
    w = place()
    paving.lay(w)
    assert sum("garage" in f.props for f in w.data["near"]["building"]) == len(w.data["drives"])


def test_the_slabs_of_a_sidewalk_lie_along_it_also_where_it_turns():
    line = shapely.LineString([(0, 0), (40, 0), (40, 30), (60, 50)])
    walk = line.buffer(suburb.WALK / 2, cap_style="square", join_style="round")
    parts, lines = suburb._stretches([walk], [line])
    assert len(lines) == 3
    assert shapely.union_all(parts).symmetric_difference(walk).area < .05 and sum(p.area for p in parts) == pytest.approx(walk.area, abs=.05)
    assert sorted(round(math.degrees(squares.heading(p, (None, []))[0])) % 180 for p in parts if p.area > 5) == [0, 45, 90]


def test_streets_are_tarred_but_where_a_state_pours_them():
    share = lambda cc, rc: suburb.poured(SimpleNamespace(place={"cc": cc, "rc": rc}))
    assert share("US", "US-NE") > .5 > .1 > share("US", "US-IL") and share("AU", "AU-NSW") < .05


def test_no_bushes_stand_in_the_strip():
    w = place()
    paving.lay(w)
    s = next(s for s in w.data["near"]["segment"] if s.props.get("lawn"))
    x, z = shapely.get_coordinates(s.geom.interpolate(.3, normalized=True))[0]
    d = surface.width_of(s) / 2 + .8
    T = np.array([[x, z + d, 2.0, 1.4, 0, 0], [x, z + 60, 2.0, 1.4, 0, 0], [x, z + d, 9.0, 3, 0, 0]], np.float32)
    T = suburb.in_strips(w, T)
    assert T[0, 2] > 4 and T[1, 2] == 2 and T[2, 2] == 9
    assert list(suburb.mown(w, T[:, 0], T[:, 1])) == [True, False, True]


def test_a_house_with_a_garden_and_a_drive_is_nobodys_shop():
    w = place()
    paving.lay(w)
    assert any(f.props.get("home") for f in w.data["near"]["building"])
    assert not any(f.props.get("home") for f in w.data["near"]["building"] if f.props.get("subtype") == "commercial")


def test_a_sidewalk_among_gardens_is_one_slab_broad_and_the_viewer_can_tell():
    w = place()
    paving.lay(w)
    P = w.data["squares"][0]
    mine = P[P[:, 4] > 700]
    assert len(mine) and mine[:, 4].min() >= 1000 * squares.SLAB - 4
    narrow = mine[(mine[:, 4] > 1000 * squares.SLAB) & (mine[:, 4] < 1001 * squares.SLAB)]
    assert len(narrow) > .5 * len(mine)


def test_slabs_follow_a_walk_that_bends():
    a = np.linspace(0, 1, 30)
    line = shapely.LineString(np.stack([40 * np.sin(a), 40 * np.cos(a)], 1))
    s, v = squares._beside(line, shapely.get_coordinates(line.interpolate(20).buffer(.7)))
    assert abs(s - 23).max() < .8 and abs(v / squares.SLAB - 1000.5).max() < .5
