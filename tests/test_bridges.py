"""Bridges over a made-up river: where their decks lie, what carries them, and who goes under."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import bridges, bundle, spans, surface
from photocopy.buildings import Mesh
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
