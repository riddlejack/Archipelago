"""Streets as broad as their kerbs say, or as the picture from the air does."""
from types import SimpleNamespace

import numpy as np
import shapely

from photocopy import breadth, surface
from photocopy.raster import Grid
from photocopy.sources.overture import Feature

ONE_WAY = [dict(access_type="denied", when=dict(heading="backward"))]


def _road(line, kind="secondary", name="Broad Street", **p):
    return Feature(shapely.LineString(line), {"id": str(line), "subtype": "road", "class": kind, "names": dict(primary=name), **p})


def _kerb(shape):
    return Feature(shape, {"id": "k", "subtype": "barrier", "class": "kerb"})


def _town(segments, kerbs=(), aerial=None, **more):
    notes = []
    return SimpleNamespace(grids=[Grid(300, 600, 0, 0)], ground=[np.zeros((600, 600), np.float32)], note=lambda *a: notes.append(a), notes=notes,
                           data=dict(aerial=aerial, near=dict(segment=list(segments), infrastructure=list(kerbs), building=[], **more)))


def test_a_street_lies_between_its_kerbs():
    a, b = _road([(-150, 2), (150, 2)], access_restrictions=ONE_WAY), _road([(150, -14), (-150, -14)], access_restrictions=ONE_WAY)
    side = _road([(0, 2), (0, 120)], "residential", "Side Street")
    w = _town([a, b, side], [_kerb(shapely.LineString([(-160, 12), (-5, 12)])), _kerb(shapely.LineString([(5, 12), (160, 12)])), _kerb(shapely.LineString([(-160, -18), (160, -18)])), _kerb(shapely.box(-160, -4, 160, -2.6))])
    breadth.lay(w)
    got = w.data["near"]["segment"]
    one = [s for s in got if s.props["id"] == a.props["id"]]
    two = [s for s in got if s.props["id"] == b.props["id"]]
    assert all(abs(surface.width_of(s) - 14.6) < .5 for s in one) and all(abs(surface.width_of(s) - 14) < .5 for s in two)
    assert max(abs(shapely.get_coordinates(s.geom)[:, 1] - 4.7).max() for s in one) < .3
    assert max(abs(shapely.get_coordinates(s.geom)[:, 1] + 11).max() for s in two) < .3
    assert "between" not in side.props
    assert [n[0] for n in w.notes] == ["streets between their kerbs"]


def test_a_street_takes_on_a_lane_before_a_crossing():
    s = _road([(-150, 0), (150, 0)])
    w = _town([s], [_kerb(shapely.LineString([(-160, 5), (160, 5)])), _kerb(shapely.LineString([(-160, -5), (40, -5), (48, -8.4), (160, -8.4)]))])
    breadth.lay(w)
    got = w.data["near"]["segment"]
    assert len(got) in (2, 3)
    for p in (-100, 0, 100):
        near = min(got, key=lambda q: q.geom.distance(shapely.Point(p, 0)))
        assert abs(surface.width_of(near) - (10 if p < 40 else 13.4)) < .5
    ends = [q.geom.coords[-1] for q in got[:-1]], [q.geom.coords[0] for q in got[1:]]
    assert np.abs(np.array(ends[0]) - ends[1]).max() < 1e-6


def _seen(between):
    g = Grid(300, 1200, 0, 0)
    x, z = g.centres()
    light = np.where(np.abs(z) < 14, .5, .8) * np.where(np.abs(z) < 5, between, 1)
    return np.stack([light] * 3, -1).astype(np.float32)


def test_nothing_is_paved_between_two_halves_that_the_air_shows_as_one_road():
    halves = lambda: [_road([(-150, 9), (150, 9)], access_restrictions=ONE_WAY), _road([(150, -9), (-150, -9)], access_restrictions=ONE_WAY)]
    w = _town(halves(), aerial=_seen(1.0))
    breadth.lay(w)
    for s in w.data["near"]["segment"]:
        at, wide = np.abs(shapely.get_coordinates(s.geom)[:, 1]).mean(), surface.width_of(s)
        assert at - wide / 2 < 1 and abs(at + wide / 2 - 9 - surface.ROAD_WIDTH["secondary"] / 2) < 1.5
    for w in (_town(halves(), aerial=_seen(.6)), _town(halves(), aerial=_seen(1.0), land=[Feature(shapely.box(-150, -2, 150, 2), {"subtype": "grass", "class": "grass"})])):
        breadth.lay(w)
        assert not any("between" in s.props for s in w.data["near"]["segment"])  # a strip of another colour, or a lawn on the map, stays
