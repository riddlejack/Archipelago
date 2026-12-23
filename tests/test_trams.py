"""The map's pieces of tram track, joined into runs that cars can go along."""
import types

import numpy as np
import shapely

from photocopy import trams


def _f(coords, **props):
    return types.SimpleNamespace(geom=shapely.LineString(coords) if len(coords) > 1 else shapely.Point(coords[0]), props=props, name=props.get("name"))


def _world(segments, points=(), **place):
    notes = []
    return types.SimpleNamespace(place=place, data=dict(near=dict(segment=list(segments), infrastructure=list(points))), note=lambda *a: notes.append(a)), notes


def _tram(i, *coords):
    return _f(coords, id=str(i), subtype="rail", **{"class": "tram"})


def test_pieces_are_joined_and_the_straightest_goes_on():
    runs = trams.join([np.array(c, float) for c in ([[0, 0], [100, 0]], [[200, 0], [100, 0]], [[100, 0], [140, 40]])])
    ends = sorted((round(shapely.LineString(c).length), abs(c[0][0] - c[-1][0])) for c in runs)
    assert ends[-1] == (200, 200) and len(runs) == 2


def test_two_tracks_run_as_one_drives_there():
    pair = [_tram(1, (-300, 0), (300, 0)), _tram(2, (-300, 3), (300, 3))]
    for cc, way in (("NL", 1), ("GB", -1)):  # x runs east and z south: who drives on the right has the southern track going east
        w, _ = _world(pair, cc=cc)
        south = next(t for t in trams.find(w)["tracks"] if t["line"][0][1] == 3)
        assert np.sign(south["line"][-1][0] - south["line"][0][0]) == way


def test_stops_tunnels_and_what_runs():
    stop = _f([(10, 0)], name="Town Hall", **{"class": "stop_position"})
    far = _f([(10, 30)], name="Elsewhere", **{"class": "stop_position"})
    w, notes = _world([_tram(1, (-300, 0), (300, 0))], [stop, far], cc="PT", locality="Porto")
    d = trams.find(w)
    assert d["tracks"][0]["make"] == "old" and d["tracks"][0]["stops"] == [[310.0, "Town Hall"]] and notes[0][1] == "mapped"
    sunk = _tram(1, (-300, 0), (300, 0))
    sunk.props["level_rules"] = [dict(value=-1, between=[0, .5])]
    w, _ = _world([sunk], cc="DE")
    d = trams.find(w)
    assert d["tracks"][0]["make"] == "modern" and round(shapely.LineString(d["tracks"][0]["line"]).length) == 300
    assert trams.find(_world([], cc="DE")[0]) is None


def test_only_san_francisco_has_cable_cars():
    hyde = _f([(0, -300), (0, 300)], id="h", subtype="road", name="Hyde Street", **{"class": "secondary"})
    line = [_tram(1, (0, -300), (0, 300)), hyde]
    assert trams.find(_world(line, cc="US", county="San Francisco")[0])["tracks"][0]["make"] == "cable"
    assert trams.find(_world(line, cc="US", locality="Boston")[0])["tracks"][0]["make"] == "modern"


def test_rails_have_no_corners_and_keep_their_ends():
    c = trams.bent(np.array([[0, 0], [40, 0], [70, 30]], float))  # the map's sharpest real bends are about half a right angle
    way = np.degrees(np.arctan2(*np.diff(c, axis=0).T[::-1]))
    assert np.abs(np.diff(way)).max() < 10 and np.allclose(c[[0, -1]], [[0, 0], [70, 30]])
    assert shapely.LineString([[0, 0], [40, 0], [70, 30]]).hausdorff_distance(shapely.LineString(c)) < 1
