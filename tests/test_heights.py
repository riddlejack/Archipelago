"""Heights, missing houses and sea walls, without the network."""
import numpy as np
import pytest
import shapely

from photocopy import facades, infill
from photocopy.raster import Grid
from photocopy.sources import heights
from photocopy.sources.overture import Feature


def box(x, z, w, h, name, **props):
    return Feature(shapely.box(x - w / 2, z - h / 2, x + w / 2, z + h / 2), dict(id=name, **props))


def picture(boxes, half=128, cell=2.0):
    """A map of buildings: (x, z, width, depth, metres tall) each."""
    g = Grid(half, int(2 * half / cell))
    x, z = g.centres()
    tall, sure = np.zeros((g.n, g.n), np.float32), np.zeros((g.n, g.n), np.float32)
    for a, b, w, h, t in boxes:
        on = (abs(x - a) < w / 2) & (abs(z - b) < h / 2)
        tall[on], sure[on] = t, .9
    return heights.Heights(g, tall, sure)


@pytest.mark.parametrize("lat, lon, token", [(4.1755, 73.5093, "3b"), (-1.2864, 36.8172, "19"), (-23.5475, -46.6361, "95"), (13.7563, 100.5018, "31"), (10.4236, -75.55, "8f"), (23.7286, 90.4125, "37")])
def test_the_sheet_a_place_is_on(lat, lon, token):
    assert heights._token(lat, lon) == token


def test_a_height_from_the_pixels():
    ones = np.ones(100)
    assert heights.level(9 * ones, .9 * ones, 200) == pytest.approx(9, abs=.6)
    assert heights.level(9 * ones, .1 * ones, 200) is None  # nothing stands there
    assert heights.level(0 * ones, .9 * ones, 200) is None
    assert heights.level(40 * ones, .9 * ones, 50) < 22  # a neighbour's height over a small house


def test_only_what_nobody_measured_is_lifted():
    m = picture([(0, 0, 20, 20, 12), (40, 0, 20, 20, 12), (80, 0, 20, 20, 12), (0, 60, 60, 60, 8), (0, 60, 24, 24, 60)])
    near = [box(0, 0, 20, 20, "bare"), box(40, 0, 20, 20, "tall", height=30.0), box(80, 0, 20, 20, "told", num_floors=4), box(0, 60, 60, 60, "tower")]
    n, k = heights.lift([m, None], near, [])
    by = {f.props["id"]: f for f in near}
    assert 10 < by["bare"].props["seen_height"] < 14 and .74 < k < 1.35
    assert "seen_height" not in by["tall"].props and by["tall"].props["height"] == 30 and "seen_height" not in by["told"].props
    assert by["tower"].props["seen_height"] > 35 > 12 > by["tower/low"].props["seen_height"]  # a tower on its hall
    assert by["tower"].geom.area + by["tower/low"].geom.area == pytest.approx(3600, rel=.02)
    assert n == 3


def test_a_number_given_to_everything_is_no_height():
    m = picture([(0, 0, 250, 250, 15)])
    town = [box(x, z, 8, 8, f"{x}/{z}", height=6.0) for x in range(-110, 111, 14) for z in range(-110, 111, 14)]
    heights.lift([m, None], town, [])
    assert all(f.props["height"] is None and f.props["seen_height"] > 10 for f in town)


def test_missing_houses_are_put_between_the_drawn_ones():
    m = picture([(0, -40, 200, 60, 10), (0, 40, 200, 60, 10)])
    drawn = [box(x, z, 9, 9, f"{x}/{z}") for x in range(-90, 91, 30) for z in (-55, -25, 25, 55)]
    street = Feature(shapely.LineString([(-120, 0), (120, 0)]), dict(id="s", subtype="road", **{"class": "residential"}))
    was = [f.geom for f in drawn]
    made = infill.plots(m, drawn, [street], [], 128)
    assert len(made) > 20
    all_ = [f.geom for f in made + drawn]
    assert sum(g.area for g in all_) > .7 * 24000  # wall to wall
    assert shapely.unary_union(all_).area > .97 * sum(g.area for g in all_)  # and side by side
    assert min(g.distance(street.geom) for g in all_) > 2.5
    assert all(b.buffer(.01).contains(a) for a, b in zip(was, (f.geom for f in drawn)))
    assert infill.plots(m, [box(0, z, 200, 60, str(z)) for z in (-40, 40)], [street], [], 128) == []  # a town that is mapped is left alone
    near, mid = dict(building=list(drawn), segment=[street]), dict(building=[], segment=[])
    n = infill.fill([m, None], near, mid)
    assert n > 20 and len(near["building"]) == len(drawn) + n
    park = Feature(shapely.box(-100, 5, 100, 75), dict(id="p", subtype="park", **{"class": "park"}))
    near, mid = dict(building=[box(x, z, 9, 9, f"{x}/{z}") for x in range(-90, 91, 30) for z in (-55, -25, 25, 55)], segment=[street]), dict(building=[], segment=[], land_use=[park])
    assert infill.fill([m, None], near, mid) > 10 and not any(f.props.get("plot") and f.geom.intersection(park.geom).area > 2 for f in near["building"]), "none in the park"


def test_a_guessed_house_yields_to_what_somebody_told_of():
    """Eleven shophouses stood beside Singapore's ArtScience Museum, on a promenade that a place file had told of."""
    near, mid = dict(building=[box(0, 0, 10, 10, "drawn")] + [Feature(shapely.box(x, 0, x + 9, 9), dict(id=f"plot/{x}", plot=True)) for x in (-5, 25, 60)]), {}
    assert infill.yield_to([], near, mid) == 0
    assert infill.yield_to([shapely.box(-10, -10, 10, 10)], near, mid) == 2
    assert [f.props["id"] for f in near["building"]] == ["drawn", "plot/60"]


def test_every_country_has_streets():
    assert all(r in facades.MIX and r + "+" in facades.MIX for r in facades.REGION.values())
    assert all(n in facades.FAMILIES for m in facades.MIX.values() for n, _ in m)
    where = lambda cc, lat: facades.region({"cc": cc}, lat, 60.0, 5.0)
    assert where("MV", 4.2) == where("IN", 31.0) == "s_asia" and where("ZA", -34.0) == "south_africa" and where("BM", 32.3) == "caribbean" and where("KE", -1.3) == "tropics"


def test_no_sea_wall_in_the_north():
    from types import SimpleNamespace as N

    from photocopy import quays
    w = N(place={"cc": "NO"}, frame=N(lat=68.0, lon=13.0), origin_elevation=3.0, data={})
    quays.lay(w)
    assert w.data["quays"] == []


def test_a_bell_tower_drawn_in_parts_is_as_tall_as_its_parts_say():
    """The outline takes in the stairs beside it: raised as one tower, it would stand twice as high."""
    from photocopy import landmarks
    from photocopy.buildings import Job, build_one
    whole, tower, porch = shapely.box(0, 0, 16, 9), shapely.box(0, 0, 9, 9), shapely.box(9, 1, 16, 8)
    p = dict(parts=[(dict(height=32.0, roof_shape="pyramidal", roof_height=6.0), tower), (dict(height=12.0, roof_shape="gabled", roof_height=2.0), porch)])
    look, family = landmarks.look("bell tower", p, "caucasus", whole.area, 7, "GE", 41.7)
    j = Job(whole, 0.0, 0.0, 9.0, 0, None, None, family, 7, True, {**p, "look": look})
    top = build_one(j)[0][:, 1].max()
    assert 32 <= top < 36
    x, z, side, _, eave, peak = j.tags["towers"][0]
    assert (side, eave, peak) == pytest.approx((9, 26, 32), abs=0.1)


def test_a_block_of_flats_on_a_hill_is_no_pyramid():
    """A house goes down its slope floor by floor; a block of six floors has one roof, or two on a long steep plot."""
    from photocopy import landmarks
    from photocopy.buildings import Job, terraces
    family = landmarks.look("bell tower", {}, "caucasus", 400, 7, "GE", 41.7)[1]

    def steps(deep, high, fall=.25):
        x, z = (v.ravel() for v in np.meshgrid(np.linspace(0, 20, 6), np.linspace(0, deep, 12)))
        j = Job(shapely.box(0, 0, 20, deep), 0.0, fall * deep / 2, high, 0, None, None, family, 7, True, {}, relief=np.stack([x, z, fall * z], 1))
        return len({round(q.planes[0][2], 1) for q in terraces(j, np.random.default_rng(1))})
    assert steps(24, 6) >= 2
    assert steps(30, 18) == 0
    assert steps(60, 18) == 2
