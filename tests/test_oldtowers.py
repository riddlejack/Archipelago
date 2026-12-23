"""What stands out from the walls of a tower of before 1945."""
from dataclasses import replace

import numpy as np
import pytest
import shapely

from photocopy import buildings as B
from photocopy import facades as fa
from photocopy import oldtowers


def tower(name, h, seed=4):
    j = B.Job(shapely.box(0, 0, 30, 24), 0.0, 0.0, h, 0.0, None, None, fa.settle(fa.FAMILIES[name], seed), seed, True, {})
    oldtowers.suit(j)
    return j


@pytest.mark.parametrize("name", sorted(oldtowers.KINDS))
@pytest.mark.parametrize("h", [30.0, 60.0, 110.0])
def test_a_base_and_a_head(name, h):
    for seed in range(5):
        j = tower(name, h, seed)
        assert j.family.dado and 3 < j.family.dado[0] < .4 * h
        plain = replace(j, family=replace(j.family, name="no old tower"))
        M, N = B.Mesh(), B.Mesh()
        for k, m in ((j, M), (plain, N)):
            B.stand(k, m, B.shape(k, np.random.default_rng(seed))[0], np.random.default_rng(seed))
        P = np.array(M.P)
        assert np.isfinite(P).all() and P[:, 1].max() < h + 14 and len(M.T) > len(N.T)
        assert len(M.T) < 60000


def test_low_houses_and_new_ones_are_left_alone():
    assert not tower("prewar tower", 20.0).family.dado
    assert not tower("white brick tower", 60.0).family.dado
