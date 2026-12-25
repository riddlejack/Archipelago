"""Nothing hangs in the air: floating.py on a finished mesh, and churches._carried on what a map says."""

import numpy as np
import pytest
import shapely

from photocopy import buildings as B, churches, floating, masses as ms
from photocopy.ornament import BLANK


def box(M, x, z, r, y0, y1):
    M.box((x, z), (1.0, 0.0), (r, r), y0, y1, BLANK)


def test_a_sound_house_is_left_alone():
    M = B.Mesh()
    box(M, 0, 0, 10, 0, 20)
    box(M, 0, 0, 3, 19.8, 40)
    was = list(M.P), list(M.T)
    assert floating.mend(M, 0.0) == [] and (M.P, M.T) == was


def test_a_turret_in_the_air_goes_and_a_ball_over_a_roof_comes_down():
    M = B.Mesh()
    box(M, 0, 0, 10, 0, 20)
    n = len(M.T)
    box(M, 14, 0, 2, 30, 42)  # beside the house, with nothing under it
    box(M, 0, 0, .4, 21.5, 22.5)
    said = dict(floating.mend(M, 0.0))
    assert set(said) == {"taken away", "let down"}
    P = np.array(M.P)[np.array(M.T)]
    assert P[..., 1].max() < 21.6 and P[..., 0].max() < 10.1 and len(M.T) > n
    assert not floating.pieces(np.array(M.P), np.array(M.T), 0.0)[0]


def test_a_tower_drawn_from_three_metres_up_reaches_the_ground():
    M = B.Mesh()
    box(M, 0, 0, 10, 0, 20)
    box(M, 30, 0, 6, 5, 34)
    assert [how for how, _ in floating.mend(M, 0.0)] == ["drawn out"]
    assert np.array(M.P)[np.array(M.P)[:, 0] > 20][:, 1].min() < .1


def test_a_bridge_between_two_houses_may_hang():
    M = B.Mesh()
    box(M, 0, 0, 5, 12, 16)
    assert floating.mend(M, 0.0) == []


def carried(*masses):
    j = type("J", (), dict(ground=0.0, base=0.0))()
    churches._carried(j, list(masses))
    return [round(m.foot, 1) for m in masses]


def test_what_a_map_hangs_beside_a_church_gets_walls_below_it():
    nave, turret = ms.flat(shapely.box(0, 0, 40, 15), -.4, 20), ms.flat(shapely.box(-5, 0, -1, 4), 18, 32)
    assert carried(nave, turret) == [-.4, -.4]
    spire = ms.flat(shapely.box(5, 5, 9, 9), 30, 50)
    assert carried(nave, spire)[1] == pytest.approx(19.7)


def test_a_porch_on_columns_and_a_flying_buttress_stay_open():
    nave = ms.flat(shapely.box(0, 0, 40, 15), -.4, 20)
    porch = ms.flat(shapely.box(-10, 0, 0, 15), 12, 16)
    posts = [ms.flat(shapely.box(-9.5, z, -8.5, z + 1), 0, 12) for z in (0, 5, 10, 14)]
    fly = ms.flat(shapely.box(20, 15.1, 21.2, 25), 12, 18, tags={"roof_shape": "skillion"})
    assert carried(nave, porch, *posts, fly)[1:2] + carried(nave, porch, *posts, fly)[-1:] == [12, 12]
