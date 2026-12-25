import numpy as np
import pytest

from photocopy import seaarches, windowrock
from photocopy.raster import Grid


def survey(e, leg=True):
    """What a map of heights has of such a rock at the origin: a rib 24 m thick and 45 m high along the line it should have, with or without what lies past the opening."""
    g = Grid(120, 240)
    x, z = np.broadcast_arrays(*g.centres())
    b = np.radians(e.toward)
    s, d = x * np.sin(b) - z * np.cos(b), x * np.cos(b) + z * np.sin(b)
    return np.where((np.abs(d) < 12) & (s < (e.wide / 2 + e.leg - 6 if leg else -e.wide / 2 - 3)), 45. if e.high < 40 else 70., -1.), g


@pytest.mark.parametrize("e", seaarches.KNOWN, ids=lambda e: e.name)
@pytest.mark.parametrize("leg", [True, False])
def test_a_famous_opening_is_as_wide_and_high_as_in_photographs(e, leg):
    if not leg and not e.crest:  # (its leg is in every survey)
        return
    T, g = survey(e, leg)
    q = seaarches.rock(T, g, e, 0, 0)
    lo, hi, _ = windowrock._profile(q)
    f, s, y, d = windowrock.body(q, lambda x, z: np.full(np.broadcast(x, z).shape, -1.), .5)
    at = s + q["s0"]
    mid = f[:, :, np.argmin(np.abs(d))]
    air = [k for k in np.flatnonzero(np.abs(at) < e.wide / 2 + 3) if (mid[k, (y > -1) & (y < .3 * e.high)] > 0).all()]
    assert e.wide * .8 <= len(air) * .5 <= e.wide * 1.15
    crown = max((y[(mid[k] > 0) & (y < e.high + 3)].max() for k in air if (mid[k, y > e.high + 3] < 0).any()))
    assert e.high * .85 <= crown + 1 <= e.high * 1.1
    # stone over it and a leg beyond, which stands on the ground
    k = np.argmin(np.abs(at - e.wide / 2 - 5))
    assert (mid[k, (y > 0) & (y < 8)] < 0).all()


def test_none_where_there_is_no_rock_and_no_second_one_beside():
    e = seaarches.KNOWN[0]
    assert seaarches.rock(np.zeros((240, 240)), Grid(120, 240), e, 0, 0) is None
    assert seaarches.same("La Porte d'Aval", 500, 0, [(e.name, 0, 0)]) and not seaarches.same("Porte d'Amont", 900, 0, [(e.name, 0, 0)])
