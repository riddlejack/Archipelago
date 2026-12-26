"""Bridges over a made-up river: where their decks lie, what carries them, and who goes under."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import bridges, bundle, spans, surface
from photocopy.buildings import Mesh
from photocopy.geo import Frame
from photocopy.raster import Grid
from photocopy.sources.overture import Feature

BRIDGE = [dict(values=["is_bridge"], between=None)]


def road(points, c="residential", **props):
    return Feature(shapely.LineString(points), {"subtype": "road", "class": c, **props})


def valley(segments, infrastructure=(), cc="FR", deep=8.0, half=25.0):
    """A river from north to south, its banks `deep` metres over the bed."""
    g = Grid(200, 400)
    x, z = g.centres()
    ground = np.where(abs(x) < half, -deep, 0).astype(np.float32)
    wet = abs(x) < half - 5
    w = SimpleNamespace(place={"cc": cc}, frame=SimpleNamespace(lat=48.8, lon=2.3), origin_elevation=30.0, grids=[g], ground=[ground], notes=[],
                        data={"near": {"segment": list(segments), "building": [], "infrastructure": list(infrastructure), "water": []}, "scans": [None], "wet": {0: wet}, "water_level": [np.full((g.n, g.n), 1.5 - deep, np.float32)]})
    w.note = lambda *a: w.notes.append(a)
    w.height = lambda x, z: g.sample(w.ground[0], np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float)))
    return w


def laid(w):
    bridges.split(w.data["near"])
    bridges.find(w)
    bridges.lay(w)
    return w.data["bridges"]


def test_a_street_is_cut_where_it_goes_onto_a_bridge():
    w = valley([road([(-100, 0), (100, 0)], road_flags=[dict(values=["is_bridge"], between=[.35, .65])])])
    bridges.split(w.data["near"])
    parts = w.data["near"]["segment"]
    assert [bridges.on_bridge(p) for p in parts] == [False, True, False]
    assert [surface.raised(p) for p in parts] == [False, True, False]
    assert parts[1].geom.length == pytest.approx(60, abs=.1)


def test_a_deck_reaches_from_bank_to_bank_over_the_water():
    w = valley([road([(-100, 0), (-30, 0)]), road([(-30, 0), (30, 0)], road_flags=BRIDGE), road([(30, 0), (100, 0)])])
    b, = laid(w)
    assert b.ends == (True, True) and abs(b.y[0]) < .2 and abs(b.y[-1]) < .2
    assert b.y.min() > -.3 and (b.y - b.low).max() > 5
    assert b.kind == "arch" or b.length > 45


def test_one_outline_is_one_bridge_whatever_runs_over_it():
    lines = [road([(-30, v), (30, v)], c, road_flags=BRIDGE) for v, c in ((-7, "footway"), (0, "secondary"), (7, "footway"))]
    deck = Feature(shapely.box(-30, -9, 30, 9), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge"), ("bridge:structure", "arch"), ("name", "Pont")]})
    b, = laid(valley(lines, [deck]))
    assert b.kind == "arch" and len(b.lines) == 3
    assert np.median(b.half) == pytest.approx(9, abs=.3)
    assert b.road[0] < -3 and b.road[1] > 3 and max(map(abs, b.road)) < 7  # between the pavements


def test_a_bridge_rises_over_the_road_beneath():
    flat = valley([road([(-90, 0), (90, 0)], "primary", road_flags=BRIDGE), road([(0, -90), (0, 90)], "secondary")], deep=0.0)
    flat.data["wet"], flat.data["water_level"] = {0: np.zeros((400, 400), bool)}, None
    b, = laid(flat)
    assert b.deck(b.length / 2) - b.ground(b.length / 2) > 4.9 and abs(b.y[0]) < .3


def test_the_road_climbs_to_a_bridge_and_not_the_deck_by_itself():
    w = valley([road([(-190, 0), (-30, 0)], "secondary"), road([(-30, 0), (30, 0)], "secondary", road_flags=BRIDGE), road([(30, 0), (190, 0)], "secondary"), road([(0, -90), (0, 90)], "secondary")], deep=0.0)
    w.data["wet"], w.data["water_level"] = {0: np.zeros((400, 400), bool)}, None
    before = w.ground[0].copy()
    b, = laid(w)
    x = np.arange(-180, 181, 3.0)
    y = np.where(np.abs(x) < b.length / 2, b.deck(x + b.length / 2), w.height(x, np.zeros(len(x))))
    assert b.deck(b.length / 2) > 3.5  # high enough for what goes under
    assert np.abs(np.diff(y) / 3).max() < .065  # and nowhere steep, nor a step where the deck begins
    assert np.allclose(w.ground[0][:40], before[:40])  # off the road the ground is what it was


def test_a_road_among_houses_is_not_buried_for_a_bridge():
    house = [Feature(shapely.box(-60, z, -45, z + 8), {}) for z in (5.5, -13.5)]
    w = valley([road([(-190, 0), (-30, 0)], "secondary"), road([(-30, 0), (30, 0)], "secondary", road_flags=BRIDGE), road([(30, 0), (190, 0)], "secondary"), road([(0, -90), (0, 90)], "secondary")], deep=0.0)
    w.data["near"]["building"] = house
    w.data["wet"], w.data["water_level"] = {0: np.zeros((400, 400), bool)}, None
    laid(w)
    assert w.height(np.array([-52.0]), np.array([7.0]))[0] < .6


def test_two_bridges_end_to_end_meet_at_one_height():
    w = valley([road([(-60, 0), (0, 0)], "motorway", road_flags=BRIDGE), road([(0, 0), (50, 45)], "primary", road_flags=BRIDGE)], half=55.0)
    a, b = laid(w)
    ends = {tuple(np.round(q.c[i]).tolist()): q.y[i] for q in (a, b) for i in (0, -1) if np.hypot(*q.c[i]) < 2}
    y = [q.y[i] for q in (a, b) for i in (0, -1) if np.hypot(*q.c[i]) < 2]
    assert ends and len(y) == 2 and abs(y[0] - y[1]) < .3


@pytest.mark.parametrize("kind", sorted(spans.MAKE))
@pytest.mark.parametrize("points", [[(-30, 0), (30, 0)], [(-90, -30), (0, 0), (90, -30)]])
def test_every_kind_can_be_built_and_looks_outward(kind, points):
    w = valley([road(points, "secondary", road_flags=BRIDGE)], half=25 if len(points) == 2 else 80)
    b, = laid(w)
    b.kind = kind
    M = Mesh()
    top, _, _ = spans.raise_bridge(SimpleNamespace(tags={"bridge": b}, where="france"), M, None, np.random.default_rng(1))
    P, N, U, K, _, T, _ = M.arrays()
    assert np.isfinite(P).all() and np.isfinite(N).all() and top < 200 and len(T) < 60000
    assert U.min() >= 0 and U.max() < 655  # they are kept as centimetres in two bytes
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 1]])
    ok = np.linalg.norm(n, axis=1) > 1e-6
    assert ((n[ok] * N[T[ok, 0]]).sum(1) < 0).mean() < .02
    deck = P[np.isin(K, (spans.ROAD, spans.FLAGS, spans.PLANKS))]
    assert deck[:, 0].min() < points[0][0] + 1 and deck[:, 0].max() > points[-1][0] - 1


def test_the_viewer_gets_the_deck_and_the_street_on_it():
    w = valley([road([(-100, 0), (-30, 0)]), road([(-30, 0), (30, 0)], road_flags=BRIDGE), road([(30, 0), (100, 0)])])
    laid(w)
    streets = bundle._streets(w)
    up = [s for s in streets if s.get("b")]
    assert len(up) == 1 and min(up[0]["p"][1::3]) > -.5
    d, = bridges.pack(w)
    assert len(d["p"]) % 4 == 0 and d["road"][0] < 0 < d["road"][1]
    assert np.isnan(bridges.deck_height(w, [0.0], [40.0])[0]) and bridges.deck_height(w, [0.0], [0.0])[0] > -.5


def test_only_a_bridge_people_visit_is_marked_as_a_sight():
    for name in ("Tower Bridge", "Golden Gate Bridge", "Karlův most", "Széchenyi lánchíd", "Ponte dell'Accademia", "Ponte Dom Luís I"):
        assert bridges.SIGHTS.search(name.lower()), name
    for name in ("Manhattan Bridge", "Water Tower Bridge", "George Washington Bridge", "Pont Mirabeau"):
        assert not bridges.SIGHTS.search(name.lower()), name


def test_a_street_forgotten_over_an_anchorage_is_still_on_the_bridge():
    flags = [dict(values=["is_bridge"], between=[.1, .4]), dict(values=["is_tunnel"], between=[.4, .5]), dict(values=["is_bridge"], between=[.5, .9])]
    near = dict(segment=[road([(0, 0), (400, 0)], "trunk", road_flags=flags)],
                infrastructure=[Feature(shapely.box(30, -9, 370, 9), dict(subtype="bridge", **{"class": "bridge"}))])
    bridges.split(near)
    on = [f for f in near["segment"] if bridges.on_bridge(f)]
    assert len(on) == 1 and abs(on[0].geom.length - 320) < 1


def test_a_great_deck_is_told_from_its_towers_and_cables():
    s = np.arange(0, 2000.0, 2)
    deck = 60 + 14 * np.sin(np.pi * s / 2000)
    rng = np.random.default_rng(2)
    h = deck[:, None] + rng.normal(0, .5, (len(s), 5))
    for t in (350, 1630):  # towers, and the cables coming down from them
        far = np.abs(s - t)
        h[far < 45] += 150
        h[:, 3:] = np.maximum(h[:, 3:], (deck + 150 - far * .9)[:, None])
    c = np.column_stack([s, 0 * s])
    b = bridges.Bridge(s, c, np.tile([0.0, 1.0], (len(s), 1)), np.full(len(s), 13.0), 0 * s, 0 * s, (-11.0, 11.0), "Great Bridge", {}, kind="suspension")
    assert bridges._long(b, h)
    assert np.abs(b.y - deck).max() < 2.5
    a, z, high = b.more["legs"]
    assert abs(a - 350) < 12 and abs(z - 1630) < 12 and abs(high - 150) < 8


def test_a_viaduct_that_leads_up_to_a_hung_bridge_is_no_hung_bridge():
    w = valley([road([(-90, 0), (90, 0)], "trunk", road_flags=BRIDGE)], half=80)
    b, = laid(w)
    b.tags.update({"bridge": "viaduct", "bridge:structure": "suspension"})
    assert bridges._kind(b, "us_west", {})[0] == "trestle"


def test_a_roofed_deck_over_a_street_is_no_covered_bridge_of_wood():
    deck = laid(valley([road([(-30, 0), (30, 0)], "footway", road_flags=BRIDGE)], half=80))[0]
    lane = laid(valley([road([(-30, 0), (30, 0)], "unclassified", road_flags=BRIDGE)], half=80))[0]
    for b in (deck, lane):
        b.tags.update({"covered": "yes", "wet": 0.0})
    assert bridges._kind(deck, "east_asia", {})[0] == "beam" and bridges._kind(lane, "us_east", {})[0] == "covered"
    deck.tags["wet"] = .8  # Lucerne's
    assert bridges._kind(deck, "alps", {})[0] == "covered"


def test_a_passage_between_two_houses_clears_the_street_below():
    """Eleven metres are too few to climb over a street from the ground: it lies level overhead, and nobody walks onto it from the street."""
    w = valley([road([(-5.5, 0), (5.5, 0)], "footway", road_flags=BRIDGE), road([(0, -90), (0, 90)], "residential")], cc="GB", deep=0.0)
    w.data["wet"], w.data["water_level"] = {0: np.zeros((400, 400), bool)}, None
    b, = laid(w)
    assert np.ptp(b.y) < .01 and b.y[0] - b.ground(b.length / 2) > 4.9
    assert np.isnan(bridges.deck_height(w, [0.0], [0.0])).all() and not bridges.pack(w)
    w = valley([road([(-90, 0), (90, 0)], "footway", road_flags=BRIDGE), road([(0, -90), (0, 90)], "residential")], cc="GB", deep=0.0)
    w.data["wet"], w.data["water_level"] = {0: np.zeros((400, 400), bool)}, None
    b, = laid(w)
    assert abs(b.y[0]) < .3 and "aloft" not in b.more  # a long one ramps up


def test_a_long_way_up_to_a_great_bridge_is_not_another_one(monkeypatch):
    """Brooklyn Bridge had a third tower: what the map draws beyond the bridge's outline is as long as its main span."""
    monkeypatch.setattr(bridges, "FAMOUS", [("great bridge", "", {"kind": "suspension", "main": 60, "towers": "stone"})])
    deck = Feature(shapely.box(-45, -8, 45, 8), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge"), ("name", "Great Bridge")], "names": {"primary": "Great Bridge"}})
    B = laid(valley([road([(-45, 0), (115, 0)], "primary", road_flags=BRIDGE, names={"primary": "Great Bridge"})], [deck]))
    assert len(B) == 2 and sorted(b.kind for b in B) == ["arch", "suspension"]
    assert max(B, key=lambda b: b.length).kind == "suspension"


def test_a_deck_that_goes_in_under_a_house_does_not_climb_onto_its_roof():
    s = np.arange(0, 290, bridges.STEP)
    roof = 5 + np.clip((s - 268) / 4, 0, 1) ** 2 * 31
    assert np.ptp(bridges._under_a_roof(roof)) < .5 and np.ptp(bridges._under_a_roof(roof[::-1])) < .5
    ramp = 5 + s * .05
    assert np.array_equal(bridges._under_a_roof(ramp), ramp)


def test_a_room_under_a_ramp_ends_below_its_low_end():
    from photocopy.buildings import _under
    s = np.linspace(0, 80, 41)
    b = bridges.Bridge(s=s, c=np.column_stack([s, 0 * s]), n=np.tile([0.0, 1.0], (41, 1)), half=np.full(41, 6.0), y=6 - s * .03, low=np.zeros(41), road=(-5, 5), name=None, tags={}, kind="beam", more={})
    b.outline = shapely.box(0, -6, 80, 6)
    assert abs(_under(b, shapely.box(20, -5, 50, 5)) - 4.5) < .02
    assert abs(_under(b, shapely.box(20, -5, 50, 40)) - 4.5) < .02  # only what lies beneath it counts


def test_nothing_stands_on_a_roof_that_a_deck_lies_over():
    from photocopy.buildings import _above
    assert _above(SimpleNamespace(tags={"beneath": True}), None, [], [], None) is None  # no tank, no chimney


def test_a_promenade_called_after_a_great_bridge_is_none(monkeypatch):
    """Brooklyn's third tower came back when the map called the way up to it "Brooklyn Bridge Promenade"."""
    monkeypatch.setattr(bridges, "FAMOUS", [("great bridge", "", {"kind": "suspension", "main": 60, "towers": "stone"})])
    w = valley([road([(-45, 0), (50, 0)], "primary", road_flags=BRIDGE, names={"primary": "Great Bridge"}),
                     road([(-45, 60), (30, 60)], "secondary", road_flags=BRIDGE, names={"primary": "Great Bridge Promenade"})])
    w.data["wet"][0] &= abs(w.grids[0].centres()[1]) < 30  # it stands on dry land
    B = laid(w)
    assert {b.name: b.kind == "suspension" for b in B} == {"Great Bridge": True, "Great Bridge Promenade": False}



def test_the_great_arch_stands_over_the_water_and_not_over_the_longer_way_up_to_it():
    """Sydney had its Harbour Bridge twice: the map has 540 metres of it over the harbour and 570 over the streets before it."""
    names = {"primary": "Sydney Harbour Bridge"}
    B = laid(valley([road([(-125, 60), (-38, 60)], "motorway", road_flags=BRIDGE, names=names), road([(-30, 60), (30, 60)], "motorway", road_flags=BRIDGE, names=names)], cc="AU"))
    assert sorted((round(b.length), b.kind == "through") for b in B) == [(60, True), (87, False)]


def test_great_towers_stand_where_the_laser_saw_them():
    for name, ((a, b), (c, d)) in bridges.STAND.items():
        f = Frame((a + c) / 2, (b + d) / 2)
        p, q = np.array(f.xz(a, b)), np.array(f.xz(c, d))
        facts = next(x for _, _, x in bridges.FAMOUS if x.get("stand") == name)
        assert abs(np.hypot(*(q - p)) - facts["main"]) < 4, name  # the published span
        u = (q - p) / np.hypot(*(q - p))
        for past, seen in ((300, True), (-20, False)):  # the whole bridge, and a piece of it that ends before the towers
            line = np.array([p - past * u, q + past * u])
            deck = SimpleNamespace(c=line, length=float(np.hypot(*(line[1] - line[0]))), more={"stand": name, "tower": facts["tower"]})
            bridges._stand(SimpleNamespace(frame=f), deck)
            assert ("legs" in deck.more) == seen
            if seen:
                assert np.allclose(deck.more["legs"][:2], (300, 300 + np.hypot(*(q - p))), atol=.1)


def test_a_gangway_comes_down_to_a_float_and_not_to_the_bed():
    w = valley([road([(-28, 0), (-14, 0)], "footway", road_flags=BRIDGE)], deep=4.0)
    b = laid(w)[0]
    y = float(b.y[int(np.argmax(b.c[:, 0]))])
    level = float(w.data["water_level"][0].flat[0])
    assert level + .3 < y < level + 1.2
    assert float(b.y[int(np.argmin(b.c[:, 0]))]) > y + .5


def test_a_great_bridges_towers_are_no_houses():
    """The map holds the Golden Gate's south tower as a building of forty parts, and its legs stand outside the deck."""
    s = np.linspace(0, 1966, 60)
    b = bridges.Bridge(s=s, c=np.column_stack([s, 0 * s]), n=np.tile([0, 1.0], (60, 1)), half=np.full(60, 13.7), y=np.full(60, 70.0), low=np.zeros(60), road=(-9, 9), name="", tags={}, kind="suspension",
                       more={"legs": (343.0, 1623.0, 150.0), "tower": 150, "planes": (13.72,)})
    one, two = bridges.footings(b)
    assert all(two.contains(shapely.Point(1623, e * 13.7).buffer(6)) for e in (1, -1)) and not two.intersects(shapely.Point(1560, 0)) and one.distance(two) > 1000
    b.more.pop("tower")
    assert bridges.footings(b) == []


def test_a_path_the_map_calls_a_bridge_on_level_ground_is_a_path():
    w = valley([road([(60, 0), (72, 0)], "footway", road_flags=BRIDGE, level_rules=[dict(value=1, between=None)]),
                road([(-40, 50), (-20, 50), (20, 50), (40, 50)], "footway", road_flags=BRIDGE)])
    assert len(laid(w)) == 1  # the one over the river
    flat, over = w.data["near"]["segment"]
    assert not surface.raised(flat) and surface.raised(over)


def test_a_little_bridge_over_a_stream_that_is_only_a_line_stays():
    w = valley([road([(60, 0), (72, 0)], "footway", road_flags=BRIDGE)])
    w.data["near"]["water"] = [Feature(shapely.LineString([(66, -40), (66, 40)]), {"subtype": "stream"})]
    assert len(laid(w)) == 1


def test_a_footbridge_ends_at_the_path_it_leads_to_and_not_on_the_terrace_past_it():
    w = valley([road([(40, 0), (52, 0)], "footway", road_flags=BRIDGE), road([(52, 0), (52.5, 20)], "footway")])
    x, _ = w.grids[0].centres()
    w.ground[0] = np.where(x > 54, 5, w.ground[0]).astype(np.float32)
    assert not laid(w)  # it lies on the ground all the way
    w = valley([road([(40, 0), (52, 0)], "footway", road_flags=BRIDGE)])  # with no path there it does go up to the terrace
    w.ground[0] = np.where(x > 54, 5, w.ground[0]).astype(np.float32)
    assert float(laid(w)[0].y.max()) > 4


def test_the_street_comes_to_the_deck_without_a_step():
    from photocopy import paving
    w = valley([road([(-190, 0), (-30, 0)], "secondary"), road([(-30, 0), (30, 0)], "secondary", road_flags=BRIDGE), road([(30, 0), (190, 0)], "secondary")], deep=6.0)
    b, = laid(w)
    b.y = b.y + .5
    streets = [(q, 4.0) for q in w.data["near"]["segment"] if not surface.raised(q)]
    paving._grade(w, [*streets, (SimpleNamespace(geom=shapely.LineString([(-60, 30), (-40, 30)])), 1.0)])  # (some of what is graded is no street)
    bridges.dig(w, w.data["bridges"])
    x = np.array([-30.5, -33, -60])
    y = w.height(x, np.zeros(3))
    assert abs(y[0] - b.y[0]) < .2 and abs(y[1] - b.y[0]) < .12 and y[2] < b.y[0] - .3


def test_the_street_under_a_bridge_is_not_heaped_up_to_the_one_that_goes_over_it():
    """Washington Street, under the Brooklyn-Queens Expressway: a street is levelled in a round about its last point, and that lay past its abutment."""
    from photocopy import paving
    ways = lambda: [road([(-190, 0), (-30, 0)], "secondary"), road([(-30, 0), (30, 0)], "secondary", road_flags=BRIDGE), road([(30, 0), (190, 0)], "secondary")]
    w = valley(ways())
    x, _ = w.grids[0].centres()
    w.ground[0] = np.where(np.abs(x) > 30, 2.4, 0).astype(np.float32)
    b, = laid(w)
    b.y = np.full(len(b.y), 2.6)
    paving._grade(w, [(q, 9.0) for q in w.data["near"]["segment"] if not surface.raised(q)], mouths=True)
    at = np.array([-26., -22, 22, 26])
    assert np.abs(w.height(at, np.zeros(4))).max() < .1 and np.abs(w.height(at, np.full(4, 5.))).max() < .1
    assert abs(w.height(np.array([-34.]), np.zeros(1))[0] - 2.6) < .2


def test_an_alley_leans_as_the_street_climbs_that_it_comes_into():
    from photocopy import paving
    w = valley([road([(-90, 0), (90, 0)], "secondary"), road([(0, 0), (0, 80)], "service")])
    x, z = w.grids[0].centres()
    w.ground[0] = (.2 * x).astype(np.float32)  # one meter in five
    paving._grade(w, [(q, surface.width_of(q) / 2 + more) for q, more in zip(w.data["near"]["segment"], (3.2, 5))], mouths=True)
    t = np.arange(-8, 8, .25)
    for off, most in ((0, .3), (3, .3), (5, .3)):  # along the street, over all its breadth: no shelf where the alley comes in
        y = w.height(t, np.full(len(t), float(off)))
        assert np.abs(np.diff(y) / .25 - .2).max() < most - .2, off
    assert np.ptp(w.height(np.array([-2., 0, 2]), np.full(3, 40.))) < .2  # and farther up the alley is level from side to side


def test_no_wires_hang_in_the_middle_of_a_european_town():
    houses = [shapely.box(x, z, x + 14, z + 12) for x in range(-90, 80, 15) for z in (-20, 8)]
    for cc, some, buried in (("PL", houses, True), ("PL", houses[:2], False), ("US", houses, False)):
        w = valley([road([(-100, 0), (100, 0)])])
        w.place = {"cc": cc}
        w.data["near"]["building"] = [Feature(g, {}) for g in some]
        assert all(("u" in s) == buried for s in bundle._streets(w)), (cc, len(some))


def test_a_footbridge_that_a_new_quay_buried_is_taken_away():
    def one(y, wet=0.):
        s = np.linspace(0, 9.4, 6)
        return SimpleNamespace(c=np.column_stack([s, s * 0]), y=np.asarray(y, float) * np.ones(6), length=9.4, road=None, rail=False, name=None, more={}, lines=[(0, 2, "footway", 0, 9)], tags={"wet": wet})

    through, gangway, sunk, good = one(np.linspace(-3.8, .1, 6)), one(np.linspace(-3.8, .1, 6), .8), one(-1.5), one(.5)
    w = SimpleNamespace(data={"bridges": [through, gangway, sunk, good]}, height=lambda x, z: np.full(len(x), -.5))
    gangway.y += 5
    assert bridges.buried(w) == [through, sunk] and w.data["bridges"] == [gangway, good]


def test_a_walk_of_boards_along_a_beach_does_not_climb_over_the_paths_to_the_water():
    boards = road([(-90, 0), (90, 0)], "footway", road_flags=BRIDGE)
    deck = Feature(boards.geom, {"subtype": "bridge", "class": "bridge", "source_tags": [("bridge", "yes"), ("surface", "wood")]})
    paths = [road([(x, -60), (x, 60)], "footway") for x in (-40, 10, 45)]
    w = valley([boards, *paths], [deck], deep=0.0)
    w.data["wet"], w.data["water_level"] = {0: np.zeros((400, 400), bool)}, None
    b, = laid(w)
    assert b.kind == "boardwalk"
    assert .1 < (b.y - b.low).min() and (b.y - b.low).max() < .4


def test_a_round_over_a_plaza_lies_level_all_the_way():
    """Its pieces lead only to one another. The laser saw the street, and over a part of it a tree; each piece had a hump of its own."""
    def piece(y, kind="tertiary"):
        n = len(y)
        s = np.linspace(0, 60, n)
        return bridges.Bridge(s, np.column_stack([s, 0 * s]), np.tile([0.0, 1.0], (n, 1)), np.full(n, 6.0), np.array(y, float), np.full(n, 8.5), None, "Plaza Drive", {}, lines=[(0.0, 9.0, kind, 0, 60.0)], more=dict(rest=True))
    flat, tree, path = piece([9.0] * 31), piece([9.0] * 20 + [10.3] * 8 + [9.0] * 3), piece([0.0] * 31, "footway")
    flat.road = tree.road = (-4.5, 4.5)
    path.road = None
    flat.more["lain"], tree.more["flat"] = flat.y.copy(), True
    free = {(0, 0): (1, -2), (0, 1): (1, -1), (1, 0): (0, -2), (1, 1): (2, -1)}
    bridges._stacked([flat, tree, path], free)
    assert flat.more.get("seen") and tree.more.get("seen") and not path.more.get("seen")
    assert np.abs(tree.y - 9).max() < .1
    high, flat = piece([12.0] * 31), piece([9.0] * 31)  # one that leads to something else was seen before that was built
    high.road = flat.road = (-4.5, 4.5)
    flat.more["lain"] = flat.y.copy()
    bridges._stacked([flat, high], {(0, 1): (1, -1), (1, 0): (0, -2)})
    assert not flat.more.get("seen")


def test_a_road_goes_on_from_a_bridge_as_high_as_the_deck():
    """The map ended Tower Bridge five metres before its outline did, and the road beyond began on the ground under the deck: nobody could drive across."""
    lines = [road([(-100, 0), (-20, 0)], "secondary"), road([(-20, 0), (20, 0)], "secondary", road_flags=BRIDGE), road([(20, 0), (100, 0)], "secondary"), road([(-20, 0), (-20, 90)], "steps"), road([(-22, -60), (-22, 60)], "footway")]
    deck = Feature(shapely.box(-30, -6, 30, 6), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge"), ("name", "Bridge")]})
    w = valley(lines, [deck])
    laid(w)
    west, over, east, steps, under = (np.reshape(s["p"], (-1, 3)) for s in bundle._streets(w))
    assert abs(west[-1, 1] - over[0, 1]) < .1 and abs(east[0, 1] - over[-1, 1]) < .1 and np.abs(west[:, 1]).max() < .5
    assert abs(steps[0, 1] - over[0, 1]) < .1 and steps[1, 1] < -4, "stairs go down from the deck at once"
    assert under[:, 1].max() < -4, "and a path that only passes below stays there"


def test_the_road_on_the_lower_of_two_decks_stays_on_it():
    """Porto's Luís I: both have one plan, and the cars from the quay drove along the upper one, among the trams."""
    def deck(y, half):
        s = np.linspace(0, 2 * half, 31)
        b = bridges.Bridge(s, np.column_stack([s - half, 0 * s]), np.tile([0.0, 1.0], (31, 1)), np.full(31, 4.0), np.full(31, float(y)), np.full(31, -8.0), (-3, 3), "Luís I", {})
        b.outline = bridges._band(b)
        return b
    w = valley([])
    w.data["bridges"] = [deck(50, 90), deck(1, 40)]
    for p in ([(-35, 0), (0, 0), (35, 0)], [(35, 0), (0, 0), (-35, 0)]):
        assert np.allclose(bridges.street_height(w, p), 1)
    w.data["bridges"].reverse()
    assert np.allclose(bridges.street_height(w, [(-88, 0), (-60, 0), (0, 0), (60, 0), (88, 0)]), 50), "who comes from the hill crosses on the upper one"


def test_the_bridges_far_up_the_river_stand_too():
    """London from the air had a river without Lambeth, Vauxhall, Chelsea or Grosvenor Bridge: past the near streets the map is asked for lines only."""
    far = [Grid(200, 400), Grid(2000, 400)]
    river = Feature(shapely.box(-100, -2000, 100, 2000), {})
    track = lambda z, level=1, **k: Feature(shapely.LineString([(-900, z), (900, z)]), {"subtype": "rail", "class": "standard_gauge", "level_rules": [dict(value=level, between=[.4, .6])], "id": f"t{z}", **k})
    street = lambda a, b, **k: road([(a, 900), (b, 900)], "primary", names={"primary": "Lambeth Bridge"}, id=f"s{a}", **k)
    lines = [street(-120, -5, road_flags=BRIDGE), street(-5, 5), street(5, 120, road_flags=BRIDGE),  # in three pieces, and the map forgot that the middle one is on the bridge
             road([(-120, 908), (120, 908)], "footway", road_flags=BRIDGE, id="d"),  # its own pavement
             road([(-120, 1200), (0, 1200)], "footway", road_flags=BRIDGE, id="e"),  # a landing stage
             track(-1000), track(-1400, -1)]  # over the river, and under it
    w = SimpleNamespace(grids=far, frame=Frame(51.49, -.12), data={"near": {"segment": []}, "mid": {"segment": lines, "water": [river]}})
    got = bridges._afar(w)
    assert sorted(round(f.geom.centroid.y) for f in got) == [-1000, 900]
    assert all(200 < f.geom.length < 260 for f in got)
    w.data["near"]["segment"] = lines
    assert not bridges._afar(w)  # they are built as every other


def test_a_great_bridge_far_off_is_left_to_the_table_that_knows_it():
    """From Dumbo the Williamsburg Bridge had its deck ten metres over the river, built from the map's line alone, where its towers and heights are known."""
    f = Frame(40.7029, -73.9896)
    at = lambda *p: np.stack(f.xz(np.array([q[0] for q in p]), np.array([q[1] for q in p])), 1)
    great, own = at((40.71198, -73.96692), (40.71516, -73.97735)), at((40.7180, -73.9665), (40.7212, -73.9770))  # and one that stands nowhere, half a mile up the river
    lines = [road(great + 9, "primary", names={"primary": "Williamsburg Bridge"}, id="a", road_flags=BRIDGE), road(own, "primary", names={"primary": "Nobody's Bridge"}, id="b", road_flags=BRIDGE)]
    river = Feature(shapely.LineString([great.mean(0), own.mean(0)]).buffer(300), {})
    w = SimpleNamespace(grids=[Grid(200, 400), Grid(4096, 400)], frame=f, data={"near": {"segment": []}, "mid": {"segment": lines, "water": [river]}})
    assert [q.props["id"] for q in bridges._afar(w)] == ["b"]


def test_a_bridge_from_before_there_was_iron_is_of_stone_though_only_feet_cross_it():
    b = laid(valley([road([(-60, 0), (60, 0)], "pedestrian", road_flags=BRIDGE)], half=80))[0]
    b.tags.update({"bridge:structure": "arch", "wet": .9})
    assert bridges._kind(b, "italy", {})[0] == "ribs"
    for year in ("134", "1479", "C15", "~1650-05"):
        assert bridges._kind(b, "italy", {}) and bridges.since({"start_date": year}) < 1780
        b.tags["start_date"] = year
        assert bridges._kind(b, "italy", {})[0] == "arch", year
    b.tags["start_date"] = "1890"
    assert bridges._kind(b, "italy", {})[0] == "ribs"


@pytest.mark.parametrize("kind", ["residential", "footway"])
def test_a_bridge_ends_on_the_street_it_comes_to_and_not_up_the_rock_behind(kind):
    """The end of a deck looks for a bank a little way on. Across the street beyond the river stood a rock, and the deck went on over the street and up its face (Setenil, 17 metres in 28)."""
    w = valley([road([(-60, 0), (-14, 0)], kind), road([(-14, 0), (14, 0)], kind, road_flags=BRIDGE), road([(14, 0), (17, 0)], kind), road([(17, -80), (17, 80)])], deep=5.0, half=12.0)
    x, _ = w.grids[0].centres()
    w.ground[0] = np.where(np.broadcast_to(x, w.ground[0].shape) > 21, 15, w.ground[0]).astype(np.float32)
    b, = laid(w)
    assert abs(b.y[0]) < .4 and abs(b.y[-1]) < .4 and b.c[:, 0].max() < 18


def test_a_street_of_setts_goes_on_as_setts_over_the_river():
    from photocopy import carriage, paving
    setts = [{"value": "paving_stones", "between": [0, .1]}, {"value": "sett", "between": [.1, 1]}]
    at = [(-60, 0), (60, 0)]
    w = valley([road(at, road_surface=setts, road_flags=BRIDGE), road([(-60, 80), (60, 80)], road_surface=[{"value": "asphalt", "between": None}], road_flags=BRIDGE)], cc="BE")
    stone, tar = sorted(laid(w), key=lambda b: b.c[:, 1].mean())
    kind, _ = paving.on_deck(w, stone)
    assert kind == paving.SETTS and paving.on_deck(w, tar) is None
    assert [q.bridge for q in carriage.over(w)] == [tar]  # no tar where stones lie
    P, runs = paving.decked(w, 100)
    assert runs[0][:3] == [100, len(P), kind] and runs[0][14:] == [0, 1] and len(runs) == 1
    s = np.linspace(0, stone.length, len(P))
    assert np.allclose(P[:, 5], stone.deck(s) + .016, atol=1e-3)  # on the deck, whatever the ground below does
    a, z = P[:, :2], P[:, :2] + P[:, 2:4] * P[:, 4:5]
    assert np.allclose(a, stone.at(s, stone.road[0]), atol=.01) and np.allclose(z, stone.at(s, stone.road[1]), atol=.01)


def test_a_belgian_bridge_of_the_railways_time_is_of_stone_and_an_old_one_of_brick():
    def walls(year, cc):
        deck = Feature(shapely.box(-30, -6, 30, 6), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge"), ("bridge:structure", "arch"), ("start_date", year)]})
        w = valley([road([(-60, 0), (60, 0)], road_flags=BRIDGE)], [deck], cc=cc)
        w.frame = SimpleNamespace(lat=51.05, lon=3.72)
        return laid(w)[0].more.get("stone")
    assert walls("1905", "BE") and not walls("1720", "BE") and not walls("1905", "NL")


def test_a_towns_bridge_leaps_its_river_and_people_walk_through_small_arches_on_the_quays():
    from photocopy import kit, spans
    s = np.linspace(0, 50, 26)
    b = bridges.Bridge(s=s, c=np.column_stack([s, 0 * s]), n=np.tile([0.0, 1.0], (26, 1)), half=np.full(26, 7.0), y=5.2 - ((s - 25) / 25) ** 2, low=np.zeros(26), road=(-5, 5), name="b", tags={}, kind="arch",
                       more={"on": (s > 16) & (s < 35), "water": -.6, "rail": "iron", "stone": "#aaa292"})
    s0, s1 = spans._abutments(b)
    small, great, other = spans._over_water(b, s0, s1)
    assert great[0] < 17 and great[1] > 34 and great[0] - small[1] > 1.5 and other[0] - great[1] > 1.5  # the piers stand on the quays
    assert all(2.6 < z - a < .5 * (great[1] - great[0]) for a, z in (small, other))
    M = kit.Kit()
    spans.arch(M, b, "low", np.random.default_rng(1))
    P = np.asarray(M.P)
    water = P[(P[:, 0] > 18.5) & (P[:, 0] < 32) & (np.abs(P[:, 2]) < 7.5)]
    assert water[:, 1].min() > .5  # nothing stands in the river
    assert P[:, 1].max() > b.y.max() + 3 and len(M.members) > 150  # lamps on the pedestals, iron between them
    b.more["on"] = s < 0  # a dry one has its arches side by side
    assert spans._over_water(b, s0, s1) is None


def test_iron_railings_are_the_low_countries():
    def rail(year, cc):
        deck = Feature(shapely.box(-30, -6, 30, 6), {"subtype": "bridge", "class": "bridge", "source_tags": [("man_made", "bridge"), ("bridge:structure", "arch"), ("start_date", year)]})
        w = valley([road([(-60, 0), (60, 0)], road_flags=BRIDGE)], [deck], cc=cc)
        w.frame = SimpleNamespace(lat=51.05, lon=3.72)
        return laid(w)[0].more.get("rail")
    assert rail("1905", "BE") == rail("1720", "NL") == "iron" and rail("1720", "BE") is None and rail("1905", "FR") is None


def test_stones_go_on_from_the_deck_to_the_first_kerb(monkeypatch):
    """Ghent: the deck ends, the street's kerb begins a step later, and bare ground came through between the two from wall to wall."""
    from types import SimpleNamespace as NS
    from photocopy import paving
    monkeypatch.setattr(paving, "on_deck", lambda w, b: (3, (.2, .18, .16)))
    b = NS(c=np.array([[0., 0.], [10., 0.], [20., 0.]]), half=np.array([5., 5., 5.]), outline=shapely.box(0, -5, 20, 5))
    street, house = shapely.box(22, -4, 60, 4), shapely.box(-30, -20, -1, 20)
    got = paving.landings(NS(data={"bridges": [b]}), [street, house])
    all_ = shapely.union_all([g for g, _ in got])
    assert all_.contains(shapely.box(20.05, -3.9, 21.95, 3.9)) and all_.contains(shapely.box(-.95, -4.9, -.05, 4.9))
    assert all_.intersection(shapely.union_all([street, house, b.outline])).area < .01 and {k for _, k in got} == {3}
    assert all_.bounds[2] < 24
