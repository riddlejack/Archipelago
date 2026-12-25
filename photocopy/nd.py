"""scipy.ndimage, with the few functions that a build spends its time in done by OpenCV where that gives the same numbers: ten to
twenty times sooner. Whatever is asked of them that OpenCV does otherwise goes to scipy as before.

    from . import nd as ndimage"""

from __future__ import annotations

import cv2
import numpy as np
from scipy import ndimage as _nd
from scipy.ndimage import *  # noqa: F403

EDGE = {"reflect": cv2.BORDER_REFLECT, "nearest": cv2.BORDER_REPLICATE, "mirror": cv2.BORDER_REFLECT_101, "constant": cv2.BORDER_CONSTANT}
SMALL = 64 * 64  # below this the way there and back costs more than it saves


def _plane(a) -> bool:
    return isinstance(a, np.ndarray) and a.ndim == 2 and a.size > SMALL and a.dtype in (np.float32, np.float64) and max(a.shape) < 32000


def _kernel(sigma: float) -> tuple[int, np.ndarray]:
    """The same row of weights as scipy's: cut off at four sigma."""
    r = int(4.0 * float(sigma) + .5)
    x = np.arange(-r, r + 1)
    k = np.exp(-.5 * (x / float(sigma)) ** 2)
    return r, k / k.sum()


def _rows(a, up, along, edge):
    """Blurred down the columns by `up` and along the rows by `along`, either of them none."""
    one = np.ones(1)
    (r0, k0), (r1, k1) = (_kernel(s) if s > 1e-15 else (0, one) for s in (up, along))
    if r0 > a.shape[0] or r1 > a.shape[1]:  # a blur wider than the picture folds back more than once
        return None
    return cv2.sepFilter2D(a, -1, k1, k0, borderType=edge)


def gaussian_filter(input, sigma, order=0, output=None, mode="reflect", cval=0.0, truncate=4.0, **k):
    """As scipy's."""
    if order == 0 and output is None and truncate == 4.0 and not k and mode in EDGE and cval == 0 and _plane(input) and np.ndim(sigma) < 2:
        up, along = (sigma, sigma) if np.ndim(sigma) == 0 else sigma
        if (out := _rows(np.ascontiguousarray(input), up, along, EDGE[mode])) is not None:
            return out
    return _nd.gaussian_filter(input, sigma, order=order, output=output, mode=mode, cval=cval, truncate=truncate, **k)


def gaussian_filter1d(input, sigma, axis=-1, order=0, output=None, mode="reflect", cval=0.0, truncate=4.0, **k):
    """As scipy's."""
    if order == 0 and output is None and truncate == 4.0 and not k and mode in EDGE and cval == 0 and _plane(input):
        s = (0.0, float(sigma)) if axis in (1, -1) else (float(sigma), 0.0)
        if (out := _rows(np.ascontiguousarray(input), *s, EDGE[mode])) is not None:
            return out
    return _nd.gaussian_filter1d(input, sigma, axis=axis, order=order, output=output, mode=mode, cval=cval, truncate=truncate, **k)


def distance_transform_edt(input, *a, **k):
    """As scipy's: how far each cell is from the nearest one that is nought."""
    if not a and not k:
        v = np.asarray(input)
        if v.ndim == 2 and v.size > SMALL and max(v.shape) < 32000:
            v = np.ascontiguousarray(v != 0, np.uint8)
            if not v.all():
                return cv2.distanceTransform(v, cv2.DIST_L2, cv2.DIST_MASK_PRECISE).astype(np.float64)
    return _nd.distance_transform_edt(input, *a, **k)


def _box(input, size, k) -> bool:
    return not k and np.ndim(size) == 0 and size is not None and int(size) == size and size % 2 == 1 and size > 1 and _plane(input) and size < min(input.shape)


def maximum_filter(input, size=None, **k):
    """As scipy's."""
    if _box(input, size, k) and not np.isnan(input).any():
        return cv2.dilate(np.ascontiguousarray(input), np.ones((int(size),) * 2, np.uint8), borderType=cv2.BORDER_REFLECT)  # (left to itself it puts the least number there is round the picture, and that is more than minus infinity: one cell of a cliff on the edge of a world ran away with all of it)
    return _nd.maximum_filter(input, size=size, **k)


def minimum_filter(input, size=None, **k):
    """As scipy's."""
    if _box(input, size, k) and not np.isnan(input).any():
        return cv2.erode(np.ascontiguousarray(input), np.ones((int(size),) * 2, np.uint8), borderType=cv2.BORDER_REFLECT)
    return _nd.minimum_filter(input, size=size, **k)


def uniform_filter(input, size=3, **k):
    """As scipy's."""
    if _box(input, size, k):
        return cv2.boxFilter(np.ascontiguousarray(input), -1, (int(size),) * 2, borderType=cv2.BORDER_REFLECT)
    return _nd.uniform_filter(input, size=size, **k)
