"""A map's road beside the real one, and a phone's reading beside the road."""
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import match, parts, roads, surface
from photocopy.camera import Camera
from photocopy.raster import Grid
from photocopy.sources import overture
from photocopy.unfold import ground


def _road(line, kind="residential"):
    return overture.Feature(shapely.LineString(line), dict(subtype="road", **{"class": kind}))


def _picture(g, real, rng):
    x, z = g.centres()
    on = shapely.contains_xy(shapely.union_all(real), x, z)
    light = np.where(on, .62, .38) + rng.normal(0, .04, x.shape)
    return np.stack([light, light * 1.02, light * .8], -1).astype(np.float32)


def test_roads_move_onto_the_ones_seen_from_the_air():
    g = Grid(200, 800, 0, 0)
    real = [shapely.LineString([(-180, -40), (0, -30), (180, 10)]), shapely.LineString([(0, -30), (20, 190)])]
    out = lambda q: shapely.affinity.translate(q, 1.5, 3.5)
    said = [_road(out(q).coords) for q in real]
    w = SimpleNamespace(data=dict(aerial=_picture(g, [q.buffer(2.6) for q in real], np.random.default_rng(1)), near=dict(segment=said, building=[])), grids=[g])
    assert roads.settle(w) == pytest.approx(3.8, abs=1.2)
    for s, q in zip(said, real):
        off = [q.distance(s.geom.interpolate(t, normalized=True)) for t in np.linspace(.1, .9, 30)]
        assert np.median(off) < .5 and max(off) < 1.3


def test_a_line_that_lies_inside_a_broad_street_is_not_drawn_out_to_its_kerb():
    """Chicago's avenues are twice as broad as their class says, and each half was laid along the kerb, or over it."""
    g = Grid(200, 800, 0, 0)
    said = _road([(-180, 0), (180, 8)], "secondary")
    was = said.geom
    w = SimpleNamespace(data=dict(aerial=_picture(g, [was.buffer(13)], np.random.default_rng(3)), near=dict(segment=[said], building=[])), grids=[g])
    roads.settle(w)
    assert was.hausdorff_distance(said.geom) < 1.5


def test_a_road_nobody_sees_from_the_air_stays_where_the_map_has_it():
    g = Grid(200, 800, 0, 0)
    s = _road([(-180, -40), (180, 10)])
    w = SimpleNamespace(data=dict(aerial=_picture(g, [shapely.Point(500, 500).buffer(1)], np.random.default_rng(2)), near=dict(segment=[s], building=[])), grids=[g])
    was = s.geom
    roads.settle(w)
    assert was.hausdorff_distance(s.geom) < 2.5


def test_a_photo_with_a_road_in_it_is_put_where_the_road_fits(world):
    street = next(s for s in world.data["near"]["segment"] if s.props.get("subtype") == "road")
    x, z = -200.0, -74.0
    true = Camera(width=1200, height=800, x=x, y=world.footing(x, z) + 1.6, z=z, yaw=80.0, pitch=-6.0, f=900.0)
    w, h = 300, 200
    s = true.scaled(w)
    Y, X = np.mgrid[0:h, 0:w] + .5
    px = np.column_stack([X.ravel(), Y.ravel()])
    near = ground(world, s, px, 300.0)
    R = s.rays(px)
    P = s.position + R * (1 / np.maximum(near, 1e-6) / (R @ -s.rotation()[:, 2]))[:, None]
    on = (near > 0) & shapely.contains_xy(street.geom.buffer(surface.width_of(street) / 2), P[:, 0], P[:, 2])
    likely = np.zeros((h * w, len(parts.NAMES)), np.float32)
    likely[np.arange(h * w), np.where(on, parts.ROAD, np.where(near > 0, parts.GRASS, parts.SKY))] = 1
    likely = likely.reshape(h, w, -1)
    given = replace(true, z=z + 6, y=world.footing(x, z + 6) + 1.6)
    got = match.on_road(world, given, likely, (x, z + 6), 6, lambda s: None)
    assert got is not None and abs(got.z - z) < 1.2 and abs(got.x - x) < 3
    assert match.on_road(world, true, likely, (x, z), 6, lambda s: None) is None


def test_what_lies_along_a_town_street_does_not_move_it_from_between_its_houses():
    g = Grid(200, 800, 0, 0)
    streets = [[(-180, k), (180, k)] for k in (-90, 0, 90)] + [[(k, -180), (k, 180)] for k in (-90, 0, 90)]
    corners = [(x, z) for x in (-180, -90, 0, 90) for z in (-180, -90, 0, 90)]
    houses = [overture.Feature(shapely.box(a, b, a + 9, b + 14), {}) for x, z in corners for a in (x + 9.5, x + 71.5) for b in (z + 9.5, z + 40, z + 66.5)]
    houses += [overture.Feature(shapely.box(a, b, a + 14, b + 9), {}) for x, z in corners for a in (x + 26, x + 46) for b in (z + 9.5, z + 71.5)]
    # the light strip is the pavement, five metres off
    light = [shapely.affinity.translate(shapely.LineString(q), 5, 5).buffer(2.6) for q in streets]
    said = [_road(q) for q in streets]
    near = dict(segment=said, building=houses)
    amid = roads._amid(said, near)
    assert amid is not None and np.hypot(*amid) < .5
    assert roads.settle(SimpleNamespace(data=dict(aerial=_picture(g, light, np.random.default_rng(3)), near=near), grids=[g])) == 0


def test_a_road_runs_in_curves_past_the_points_of_the_map():
    # a bend told by a point every thirty metres, in two pieces that meet at one of them, and a lane that joins there
    a = np.radians(np.arange(0, 61, 6))
    c = np.stack([300 * np.sin(a), 300 - 300 * np.cos(a)], 1)
    one, two, lane = _road(c[:6]), _road(c[5:]), _road([tuple(c[5]), tuple(c[5] + [30, -60])])
    w = SimpleNamespace(data=dict(near=dict(segment=[one, two, lane])))
    assert roads.ease(w) > 5
    whole = np.vstack([one.geom.coords, list(two.geom.coords)[1:]])
    d = np.diff(whole, axis=0)
    turn = np.abs(np.diff(np.unwrap(np.arctan2(d[:, 1], d[:, 0]))))
    assert turn.max() < np.radians(2.2)  # was six degrees at every point
    assert np.abs(np.hypot(whole[:, 0], whole[:, 1] - 300) - 300).max() < .75
    assert one.geom.coords[-1] == two.geom.coords[0] == lane.geom.coords[0]


def test_a_corner_of_a_block_stays_a_corner():
    s = _road([(0, 0), (80, 0), (80, 90)])
    roads.ease(SimpleNamespace(data=dict(near=dict(segment=[s]))))
    assert (80, 0) in [tuple(p) for p in s.geom.coords]
