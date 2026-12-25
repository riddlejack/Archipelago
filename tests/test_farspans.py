"""Great bridges on the horizon (photocopy/farspans.py)."""
import math
from types import SimpleNamespace

import numpy as np
import pytest

from photocopy import farspans, geo
from photocopy import kit as K


def world(lat, lon, bridges=(), touches=()):
    return SimpleNamespace(frame=geo.Frame(lat, lon), data=dict(bridges=list(bridges), touches=list(touches)), origin_elevation=40.0, height=lambda x, z: np.full(np.shape(np.atleast_1d(x)), -40.0))


def test_the_table_holds_bridges_that_can_be():
    T = farspans.table()
    assert len(T) > 250 and len({(r[0], str(r[2])) for r in T}) == len(T)
    for name, kind, towers, ends, top, deck, wide, paint in T:
        assert kind in ("hung", "stayed", "arch", "cantilever") and 2 <= len(towers) <= 12 and len(ends) == 2, name
        k = 111320 * math.cos(math.radians(towers[0][0]))
        gaps = [math.hypot((b[0] - a[0]) * 110950, (b[1] - a[1]) * k) for a, b in zip(towers, towers[1:])]
        assert 280 < max(gaps) < 2100, (name, gaps)
        assert 0 < deck < 700 and deck + (-4 if kind == "arch" else 15) < top < 800 and 5 < wide < 65, name
        assert paint == "" or len(paint) == 7


def test_san_francisco_sees_its_golden_gate_and_a_far_town_does_not():
    assert "Golden Gate Bridge" in [r[0] for r in farspans.seen(37.8021, -122.4187)]
    assert not farspans.seen(38.58, -121.49)  # Sacramento


def test_it_stands_where_it_does_and_costs_little():
    out = K.Kit()
    assert "Golden Gate Bridge" in farspans.stand(w := world(37.8021, -122.4187), out)
    M = np.array([m[:8] for m in out.members], float)
    near = M[np.hypot(M[:, 0] + 5210, M[:, 2] + 1320) < 60]  # about the south tower
    foot = -40 - geo.drop(5210 ** 2 + 1320 ** 2)
    assert abs(near[:, [1, 5]].max() - (foot + 227)) < 6
    assert len(out.members) < 9000 and not out.T
    assert all(np.isfinite(v) for m in out.members for v in m[:8])


@pytest.mark.parametrize("name", ["hung", "stayed", "arch", "cantilever"])
def test_every_kind_can_be_drawn_and_reaches_its_height(name):
    row = next(r for r in farspans.table() if r[1] == name)
    out = K.Kit()
    assert row[0] in farspans.stand(world(row[2][0][0] + .03, row[2][0][1]), out)
    top = max(max(m[1], m[5]) for m in out.members)
    assert row[4] - 12 < top + 40 < row[4] + 14


def test_what_stands_near_by_is_left_to_its_own_builder():
    r = next(r for r in farspans.table() if r[0] == "Golden Gate Bridge")
    w = world(37.81, -122.477)
    x, z = w.frame.xz(np.array([p[0] for p in r[2]]), np.array([p[1] for p in r[2]]))
    b = SimpleNamespace(c=np.stack([x, z], 1), length=1280.0)
    assert "Golden Gate Bridge" not in farspans.stand(world(37.81, -122.477, [b]), K.Kit())
