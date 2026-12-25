from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import lanes, road_tables, touches, traffic_tables


def street(c, wide, way=0):
    said = [{"access_type": "denied", "when": {"heading": "backward" if way > 0 else "forward"}}] if way else []
    return SimpleNamespace(props={"class": c, "fits": wide, "access_restrictions": said}, geom=None)


@pytest.mark.parametrize("cc", ["US", "GB", "JP", "IT", "IN", "KE", "NL"])
@pytest.mark.parametrize("c", ["primary", "tertiary", "residential", "service"])
@pytest.mark.parametrize("wide", [2.8, 4.5, 6.0, 8.0, 11.0, 17.0, 24.0])
def test_a_section_fills_the_street_and_each_keeps_to_its_side(cc, c, wide):
    t = traffic_tables.traffic(cc)
    for way in (0, 1, -1):
        for town in (True, False):
            for u in (.1, .5, .9):
                x = lanes.section(street(c, wide, way), t, town, lambda n: (u + .37 * n) % 1)
                assert x[0][0] == pytest.approx(-wide / 2, abs=.02) and x[-1][1] == pytest.approx(wide / 2, abs=.02)
                assert all(b[0] == pytest.approx(a[1], abs=.02) for a, b in zip(x, x[1:]))
                driven = [q for q in x if q[2] in ("cars", "bus")]
                assert driven and all(q[1] - q[0] > 2.3 for q in driven)
                if way:
                    assert {q[3] for q in driven} == {way}
                else:
                    keep = -1 if t.left else 1
                    for q in driven:
                        assert q[3] == 0 or q[3] == keep * (1 if q[0] + q[1] > sum(sum(p[:2]) for p in driven) / len(driven) else -1)


def test_every_country_has_a_look_and_traffic():
    for cc in road_tables.LOOKS:
        assert road_tables.look(cc).tar[0] > 0
        assert abs(sum(traffic_tables.traffic(cc).bodies.values()) - 1) < .01


def test_a_city_is_known_by_any_name_its_place_has():
    w = SimpleNamespace(place={"cc": "US", "rc": "US-NY", "locality": "Manhattan", "county": "New York County"})
    assert lanes.traffic(w).livery["taxi"][0][1] == "yellow"
    # Overture calls Times Square's locality New York, and only its county says that it is Manhattan
    w.place["locality"] = "New York"
    assert lanes.traffic(w).bodies["taxi"] > 2 * traffic_tables.traffic("US", "US-NY", "New York").bodies["taxi"]


# ------------------------------------------------------------------------------------------------ what is allowed where, and bridges


def test_rules_are_the_ones_of_the_place():
    us, gb, ny = lanes.rules("US"), lanes.rules("GB"), lanes.rules("US", "US-NY")
    assert set(us) == set(gb) == set(ny)
    assert all(3 <= r["junction"] <= 10 and 0 < r["crossing"] < 40 and r["hydrant"] <= 6 for r in (us, gb, ny))
    assert not us["against"] and gb["against"]  # one may face the traffic when parked in Britain by day, in America never
    assert lanes.rules(None)["crossing"] > 0


class Deck:
    """A straight bridge along x, `half` metres either side of its middle. Right of its way is south."""

    def __init__(self, half, lines, name=None, road=None):
        self.name, self.lines, self.road, self.strips = name, lines, road, None
        self.length, self.half, self.c = 200.0, np.full(5, half), np.array([[0.0, 0], [200, 0]])
        self.outline = shapely.box(0, -half, 200, half)

    def at(self, s, v=0.0):
        return np.array([s, v])

    def wide(self, s):
        return self.half[0]


def world(cc="US", **more):
    return SimpleNamespace(place={"cc": cc}, data={"near": {}, **more}, frame=SimpleNamespace(latlon=lambda x, y: (40.7058, -73.9964)))


def in_order(x):
    return all(b[0] >= a[1] - .02 for a, b in zip(x, x[1:]))


def test_brooklyn_bridge_has_its_walk_between_the_roadways():
    lines = [(-7.5, 9.6, "trunk", -1, 200), (0, 2, "footway", 0, 200), (4.8, 2.4, "cycleway", 0, 200), (9.5, 6.4, "trunk", 1, 200)]
    b = Deck(13, lines, "Brooklyn Bridge")
    x = lanes.strips_of(b, world())
    assert in_order(x) and x[0][0] >= -13 and x[-1][1] <= 13
    uses = [q[3] for q in x]
    assert uses.count("cars") == 2 and uses[0] == uses[-1] == "cars" and "foot" in uses[1:-1] and "cycle" in uses[1:-1]
    assert sum(sum(q[4]) for q in x if q[3] == "cars") == 5
    assert all(q[4][0] == 0 for q in x[:1]) and x[-1][4][1] == 0  # each half its own way



def test_what_a_builder_says_lies_across_a_bridge_stands():
    b = Deck(6, [(0, 7, "residential", 0, 200)])
    b.strips = [(-6, -3, .15, "foot", (1, 1)), (-3, 6, 0, "cars", (2, 1))]
    assert lanes.strips_of(b, world()) == b.strips


@pytest.mark.parametrize("half,way", [(4.5, 0), (4.5, 1), (7, 0), (2.9, 1)])
def test_a_street_keeps_its_pavements_over_a_bridge(half, way):
    x = lanes.strips_of(Deck(half, [(0, 9.0, "residential", way, 200)]), world("NL"))
    assert in_order(x) and [q[3] for q in x] == ["foot", "cars", "foot"]
    assert all(q[1] - q[0] >= .69 for q in x)
    big = lanes.strips_of(Deck(half, [(0, 9.0, "motorway", way, 200)]), world("NL"))
    assert [q[3] for q in big] == ["cars"]  # nobody walks there


@pytest.mark.parametrize("walked", [False, True])
@pytest.mark.parametrize("turned", [False, True])
def test_a_bridge_has_the_lanes_of_the_road_that_comes_to_it(turned, walked):
    b = Deck(7, [(0, 11.0, "secondary", 0, 200)])
    x = [[-5.5, -5, "half", 0], [-5, -1.5, "cars", -1], [-1.5, 1.5, "turn", 0], [1.5, 5, "cars", 1], [5, 5.5, "edge", 0]]
    line = [(-80, 0), (0, 0)][::-1 if turned else 1]
    w = world("CA", near={"segment": [SimpleNamespace(props={"subtype": "road", "class": "secondary", "section": x, "walked": walked}, geom=shapely.LineString(line), name=None)]})
    got = lanes.strips_of(b, w)
    drives = [q for q in got if q[3] in ("cars", "turn")]
    assert in_order(got) and [q[:2] for q in drives] == [(-5, -1.5), (-1.5, 1.5), (1.5, 5)]
    assert [q[4] for q in drives if q[3] == "cars"] == [(0, 1), (1, 0)]  # whichever way the road is drawn
    assert got[0][3] == got[-1][3] == ("foot" if walked else "edge")  # a shoulder where there was one, a pavement where there was one


def test_a_street_drawn_against_its_bridge_has_the_section_turned_round():
    b = Deck(7, [(0, 7.0, "residential", 0, 200)])
    b.strips = [(-6, -4, 0, "foot", (1, 1)), (-4, 5, 0, "cars", (2, 1)), (5, 6, 0, "foot", (1, 1))]
    w = world("US", bridges=[b])
    on = lambda p: lanes.on_bridge(w, SimpleNamespace(props={"class": "residential"}, geom=shapely.LineString(p), name=None))
    x, back = on([(20, 0), (180, 0)]), on([(180, 0), (20, 0)])
    assert [q[2:] for q in x] == [["cars", -1], ["cars", 1], ["cars", 1]]
    assert back == [[-q[1], -q[0], q[2], -q[3]] for q in reversed(x)]
    assert on([(100, -30), (100, 30)]) is None  # a street that passes under it has a section of its own


def test_a_bridge_broader_than_long_says_nothing_of_what_lies_across_it():
    street = lambda p: SimpleNamespace(props={"class": "residential", "road_flags": [{"values": ["is_bridge"]}]}, geom=shapely.LineString(p), name=None)
    b = Deck(6, [(0, 7, "residential", 0, 200)])
    assert lanes.strips_of(b, world(near={"segment": [street([(0, 0), (200, 0)])]}))
    assert lanes.strips_of(b, world(near={"segment": [street([(100, -30), (100, 30)])]})) == []


def test_a_road_through_open_country_has_two_lanes_and_one_through_a_gorge_two_narrow_ones():
    from photocopy import surface
    from photocopy.raster import Grid
    from photocopy.sources import overture
    NS = SimpleNamespace
    g = Grid(256, 512)
    x, z = g.centres()
    seg = lambda z0, c="primary": overture.Feature(shapely.LineString([(-200, z0), (200, z0)]), {"class": c, "subtype": "road"})
    flat, deep, town = seg(150), seg(-100, "secondary"), seg(20)
    ground = np.where(np.abs(z + 100) > 12, 60.0, 0.0).astype(np.float32) * (z < -40)
    cover = np.full((512, 512), 30, np.uint8)
    cover[int(512 * .5):int(512 * .6)] = 50
    near = dict(segment=[flat, deep, town])
    w = NS(place=dict(cc="MA"), data=dict(near=near, mid={}, dossier={}), grids=[g, g], ground=[ground, ground], receipt=[], note=lambda *a, **k: w.receipt.append(a))
    surface.country(g, cover, near)
    surface.open_roads(w)
    surface.fit_roads(near["segment"], [], "MA")
    t = traffic_tables.traffic("MA")
    cars = lambda s: sum(q[2] == "cars" for q in lanes.section(s, t, not s.props["country"], lambda n: .5))
    assert surface.width_of(flat) == 7 and cars(flat) == 2 and not surface.walled(flat.geom, g, ground)
    assert surface.width_of(deep) <= 6.4 and cars(deep) == 2 and surface.walled(deep.geom, g, ground) == 1 and "gorge" in w.receipt[0][0]
    assert surface.width_of(town) == 12 and not town.props["country"]


def test_few_ride_in_the_frost_but_where_everybody_does():
    ride = lambda t: t.bodies["motorcycle"] + t.bodies["scooter"]
    norway, vietnam = traffic_tables.traffic("NO"), traffic_tables.traffic("VN")
    assert ride(traffic_tables.chilled(norway, -10)) < .1 * ride(norway) and traffic_tables.chilled(norway, 20) is norway
    assert ride(traffic_tables.chilled(vietnam, 2)) > .95 * ride(vietnam)
    assert abs(sum(traffic_tables.chilled(norway, -10).bodies.values()) - 1) < .01


def test_a_city_that_crawls_has_fuller_streets_and_manhattan_its_yellow_cabs():
    here, island = traffic_tables.traffic("US", "US-NY", "New York"), traffic_tables.traffic("US", "US-NY", "Manhattan")
    assert island.busy > here.busy > traffic_tables.traffic("US").busy
    assert island.bodies["taxi"] > 2 * here.bodies["taxi"] and [c[1] for c in island.livery["taxi"]] == ["yellow"]


def test_a_block_that_somebody_looked_at_has_the_lanes_and_the_parking_they_saw():
    square, on = (SimpleNamespace(name="Main Street", geom=shapely.LineString([(0, z), (0, z - 100)]), props={"subtype": "road", "class": "secondary"}) for z in (0, -100))
    w = SimpleNamespace(data={"near": {"segment": [square, on]}}, frame=SimpleNamespace(xz=lambda la, lo: (lo, la)))
    touches._road(w, "-50,1", {"road": "-50,1", "block": True, "width": 20, "lanes": 3, "parking": {"west": "angled", "east": "parallel"}})
    assert "kerbs" not in on.props  # the next block is another matter
    x = lanes.section(square, traffic_tables.traffic("US"), True, lambda n: .5)
    assert [q[2] for q in x] == ["angled", "cars", "turn", "cars", "park"] and x[0][0] == -10 and x[-1][1] == 10  # it runs north, so west is on its left
    touches._road(w, "Main Street", {"road": "Main Street", "parking": "none"})
    assert not {"park", "angled"} & {q[2] for s in (square, on) for q in lanes.section(s, traffic_tables.traffic("US"), True, lambda n: .5)}


def test_cars_drive_on_the_tracks_where_a_street_has_them():
    s = street("secondary", 14)
    s.props["tracks"] = True
    x = lanes.section(s, traffic_tables.traffic("US", "US-CA", "San Francisco"), True, lambda n: .5)
    assert [q[2] for q in x] == ["park", "cars", "cars", "park"]


def test_breadth_that_no_lane_needs_is_parked_on():
    t = traffic_tables.traffic("US", "US-CA", "San Francisco")
    for c, wide in (("secondary", 13), ("tertiary", 13), ("tertiary", 17), ("secondary", 18)):
        x = lanes.section(street(c, wide), t, True, lambda n: .9 if n == 1 else .5)
        assert [x[0][2], x[-1][2]] == ["park", "park"] and sum(q[2] == "cars" for q in x) <= 4


def test_kerbs_that_step_in_before_a_crossing_do_so_for_that_stretch_alone():
    street = SimpleNamespace(name="Main Street", geom=shapely.LineString([(0, 0), (100, 0)]), props={"subtype": "road", "class": "secondary", "level_rules": [dict(value=1, between=[.5, .9])]})
    roads = [street]
    w = SimpleNamespace(data={"near": {"segment": roads}}, frame=SimpleNamespace(xz=lambda la, lo: (lo, la)))
    touches._road(w, "Main Street", {"road": "Main Street", "width": 14, "lanes": 2, "parking": "parallel"})
    touches._road(w, "2,80", {"road": "2,80", "within": 20, "width": 9.3, "parking": "none"})
    assert sorted((f.geom.bounds[0], f.geom.bounds[2]) for f in roads) == [(0, 60), (60, 100)]
    wide, slim = sorted(roads, key=lambda f: f.geom.bounds[0])
    assert (wide.props["width_rules"][0]["value"], slim.props["width_rules"][0]["value"], slim.props["lanes_told"]) == (14, 9.3, 2)
    assert "park" in {q[2] for q in lanes.section(wide, traffic_tables.traffic("US"), True, lambda n: .5)} and "park" not in {q[2] for q in lanes.section(slim, traffic_tables.traffic("US"), True, lambda n: .5)}
    assert [round(v, 6) for v in slim.props["level_rules"][0]["between"]] == [0, .75] and [round(v, 6) for v in wide.props["level_rules"][0]["between"]] == [round(5 / 6, 6), 1]



def test_a_photo_of_a_road_says_what_tar_it_is():
    from photocopy import dress, surface
    laid, ground = np.full(3, .075), {surface.SOIL: (.9, 0., 0., 20000, .2, -.4), surface.SCRUB: (.8, 0., 0., 9000, .2, -.3)}
    pale, sure = dress.tarmac({"a": ground | {surface.ASPHALT: (1.6, 0., 0., 21000, 0., 0.)}}, laid)
    dark, _ = dress.tarmac({"a": ground | {surface.ASPHALT: (.5, 0., 0., 21000, 0., 0.)}}, laid)
    assert sure > .8 and .12 < pale.mean() < .17 and dark.mean() < .06 and np.ptp(pale) < .03
    assert dress.tarmac({"a": ground}, laid) is None and dress.tarmac({"a": ground | {surface.ASPHALT: (1.6, 0., 0., 300, 0., 0.)}}, laid) is None


def test_a_private_road_is_told_to_the_viewer():
    from types import SimpleNamespace

    from photocopy import bundle
    line = np.column_stack([np.linspace(0, 40, 5), np.zeros(5), np.zeros(5)])
    of = lambda rules: SimpleNamespace(name=None, props={"class": "residential", "subtype": "road", "access_restrictions": rules}, geom=shapely.LineString(line[:, [0, 2]]))
    w = SimpleNamespace(data=dict(near={}), place=dict(cc="US"))
    own = [dict(access_type="allowed", when=dict(recognized=["as_private"]), between=None)]
    assert bundle._street(w, of(own), "residential", None, line)["v"] == 1
    assert "v" not in bundle._street(w, of(None), "residential", None, line)
    assert "v" not in bundle._street(w, of([dict(access_type="designated", when=dict(recognized=None, mode=["hgv"]))]), "residential", None, line)


def test_a_speed_limit_by_the_map():
    from types import SimpleNamespace as N
    from photocopy import surface
    said = lambda *r: surface.limit(N(props=dict(speed_limits=list(r))))
    assert said(dict(max_speed=dict(value=20, unit="mph"))) == 32 and said(dict(max_speed=dict(value=50, unit="km/h"))) == 50
    assert said(dict(max_speed=dict(value=30, unit="mph"), between=[0, .4])) == said(dict(max_speed=dict(value=80, unit="km/h"), when=dict(vehicle=[1]))) == said() == 0
