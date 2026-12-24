"""Churches in New Mexico are missions of mud brick, not white boxes with a needle on top."""
from dataclasses import replace

import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import facades as fa
from photocopy import landmarks, pueblo


def test_where_they_stand():
    assert pueblo.here("US", 35.6872, -105.9382) and not pueblo.here("US", 42.36, -71.06) and not pueblo.here("MX", 31.7, -106.4)
    kin, family = landmarks.look("church", {"name": "San Miguel"}, "pueblo", 400, 3, "US", 35.7)
    assert kin.cap == "mud" and kin.tower in ("twin", "front") and family.skin == fa.STUCCO
    assert landmarks.look("church", {"name": "First Baptist Church"}, "pueblo", 400, 3, "US", 35.7)[0].cote is False
    assert landmarks.look("church", {"name": "Cathedral Basilica of Saint Francis", "class": "cathedral"}, "pueblo", 1900, 3, "US", 35.7)[0].cap == "flat"


@pytest.mark.parametrize("tower, near", [("twin", True), ("front", True), ("", True), ("twin", False)])
def test_every_face_looks_outward(tower, near):
    poly = shapely.union(shapely.box(0, -30, 12, 0), shapely.box(-2.5, -22, 14.5, -15))
    kin, family = landmarks.look("church", {"name": "San José"}, "pueblo", poly.area, 5, "US", 35.6)
    ring = B.rings(poly)[0]
    way = np.roll(ring, -1, 0) - ring
    j = B.Job(poly, -.1, 0., None, 2, None, None, fa.settle(family, 3), 7, near, {"id": "x"}, edges=np.array([[B.FRONT if q[0] > 1 else B.SIDE, -1e9, 0, 0, 9] for q in way], float), where="pueblo")
    M = B.Mesh()
    top, _, _ = pueblo.raise_mission(j, M, replace(kin, tower=tower), np.random.default_rng(1))
    P, N, T = np.array(M.P, float), np.array(M.N, float), np.array(M.T)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    turned = (n * N[T].mean(1)).sum(1) < -1e-6
    assert turned.mean() < .01 and 8 < top < 18
    assert P[:, 2].max() < 5 and (P[P[:, 1] > top - 1][:, 2] > -5).all()  # the bells hang on the street's side
