"""A coarse survey over a small house: its roof keeps the slope of its region, and a level one stays level."""
import numpy as np
import shapely

from photocopy import buildings as B
from photocopy import facades as fa


def _job(heights, name="rorbu", poly=shapely.box(0, 0, 11, 8), **tags):
    x, z = (q.ravel() for q in np.meshgrid(np.arange(.5, 11), np.arange(.5, 8)))
    rng = np.random.default_rng(4)
    return B.Job(poly=poly, base=0.0, ground=0.0, height=5.0, min_height=0.0, floors=None, shape=None, family=fa.FAMILIES[name], seed=1, near=True, tags=tags, laser=(x, z, heights(x, z, rng), 1.0))


def _flat(j):
    return sum(b.poly.area for b in B.shape(j, np.random.default_rng(2))[0] if b.kind == B.FLAT) > .5 * j.poly.area


def test_a_cabin_the_survey_blurred_has_its_gables():
    assert not _flat(_job(lambda x, z, rng: 5.5 + rng.uniform(-.9, .9, len(x))))


def test_its_ridge_is_no_higher_than_the_survey_saw():
    j = _job(lambda x, z, rng: 5.5 + rng.uniform(-.9, .9, len(x)))
    blocks, seen = B.shape(j, np.random.default_rng(2))
    assert seen and max(float(np.max(b.top(*np.asarray(b.poly.exterior.coords)[:, :2].T))) for b in blocks) < 6.8


def test_a_level_roof_stays_level():
    assert _flat(_job(lambda x, z, rng: 5.5 + rng.uniform(-.08, .08, len(x))))


def test_a_house_of_a_land_of_flat_roofs_stays_flat():
    flat = next(n for n, f in fa.FAMILIES.items() if f.pitched == 0)
    assert _flat(_job(lambda x, z, rng: 5.5 + rng.uniform(-.9, .9, len(x)), flat))
