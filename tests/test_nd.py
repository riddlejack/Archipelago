"""The quick way gives scipy's numbers."""

import numpy as np
import pytest
from scipy import ndimage

from photocopy import nd

A = np.random.default_rng(4).normal(size=(143, 211))


@pytest.mark.parametrize("kind", [np.float32, np.float64])
@pytest.mark.parametrize("name, more", [("gaussian_filter", dict(sigma=1.5)), ("gaussian_filter", dict(sigma=(4, 9))), ("gaussian_filter", dict(sigma=(0, 2.5), mode="nearest")), ("gaussian_filter", dict(sigma=60)), ("gaussian_filter", dict(sigma=6, mode="constant")),
                                        ("gaussian_filter", dict(sigma=3, mode="wrap")), ("gaussian_filter1d", dict(sigma=3, axis=0)), ("gaussian_filter1d", dict(sigma=5)), ("maximum_filter", dict(size=5)),
                                        ("minimum_filter", dict(size=9)), ("maximum_filter", dict(size=4)), ("uniform_filter", dict(size=7)), ("uniform_filter", dict(size=6)), ("uniform_filter", dict(size=(3, 5)))])
def test_the_same_numbers(name, more, kind):
    a = A.astype(kind)
    want, got = getattr(ndimage, name)(a, **more), getattr(nd, name)(a, **more)
    assert got.dtype == want.dtype and got.shape == want.shape and np.abs(got - want).max() < 3e-6


def test_the_same_distances():
    for m in (A > 2.5, A < 2.5, np.ones((90, 90), bool), np.zeros((90, 90), bool)):
        assert np.abs(ndimage.distance_transform_edt(m) - nd.distance_transform_edt(m)).max() < 1e-4
    d, i = nd.distance_transform_edt(A > 1, return_indices=True)
    assert i.shape == (2, *A.shape) and nd.label(A > 1)[1] == ndimage.label(A > 1)[1]


def test_nothing_at_the_rim_of_a_picture_is_still_nothing():
    """Cells left out are told as minus infinity. A corner full of them came back as the least number there is, which passes for a height."""
    a = np.arange(400, dtype=np.float32).reshape(20, 20)
    a[:6, :6] = -np.inf
    for k in (3, 4, 9):
        assert np.array_equal(nd.maximum_filter(a, k), ndimage.maximum_filter(a, k))
        assert np.array_equal(nd.minimum_filter(-a, k), ndimage.minimum_filter(-a, k))
