"""The Gothic town halls of Brabant and Flanders (photocopy/clothhall.py)."""
import numpy as np
import pytest
import shapely

from photocopy import buildings as B, clothhall, facades as fa

GOTHIC = {"castle": True, "cloth": True, "range": True, "roof_shape": "hipped", "names": {"primary": "Town hall"}}


def hall(high=21.6, tags=GOTHIC, near=True):
    poly = shapely.geometry.polygon.orient(shapely.box(-24, -7, 24, 7), 1)
    street = np.array([[B.SIDE, -1e9, 0, 0, 40]] * 4, float)
    r = B.rings(poly)[0]
    for i in range(4):
        street[i][0] = B.FRONT if abs(r[(i + 1) % 4][0] - r[i][0]) > 20 else B.SIDE
    f = fa.FAMILIES["cloth hall"]
    j = B.Job(poly, 0, 0, high, 0, None, None, f, 7, near, dict(tags))
    j.edges = street
    return B.assemble([j], ["k"])


def test_it_has_an_arcade_tracery_saints_and_dormers():
    m = hall()
    P, T, K = np.asarray(m["position"], float), m["index"].reshape(-1, 3), np.asarray(m["kind"])
    used = np.unique(T)
    assert 20_000 < len(T) < 130_000 and np.isfinite(P[used]).all()
    glass = P[np.unique(T[K[T[:, 0]] == B.GLASS])]
    assert glass[:, 1].min() < 5 and glass[:, 1].max() > 14  # on the ground under the arches, and on both floors over them
    dark = P[np.unique(T[K[T[:, 0]] == 19])]
    assert dark[:, 1].min() < 1 and np.ptp(dark[dark[:, 1] > 19][:, 1]) > 4  # doors, and dormers over one another


def test_a_lower_one_has_two_floors_and_no_arcade():
    tall, low = hall(), hall(14.0)
    assert 5_000 < len(low["index"]) < len(tall["index"])


def test_far_off_it_is_a_plain_house():
    assert len(hall(near=False)["index"]) / 3 < 3_000


@pytest.mark.parametrize("ys,yes", [([20, 20], True), ([20, 26, 20], True), ([20, 24], False), ([8, 8], False)])
def test_which_walls_it_builds(ys, yes):
    from types import SimpleNamespace as NS
    assert clothhall.fits(NS(near=True, tags=GOTHIC), 12, np.linspace(0, 1, len(ys)), ys, 0) == yes
    assert not clothhall.fits(NS(near=True, tags={"castle": True}), 12, [0, 1], [20, 20], 0)
