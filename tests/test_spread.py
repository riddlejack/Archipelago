"""Trees for canopy that is seen too coarsely to tell one from the next."""
import numpy as np

from photocopy import trees
from photocopy.raster import Grid


def test_far_scrub_is_drawn_as_bushes_and_not_as_dashes():
    g = Grid(3000, 200)
    low, tall = np.full((g.n, g.n), 3.0), np.full((g.n, g.n), 22.0)
    for h, wide in ((low, 4.0), (tall, 12.7)):
        T, = trees.spread([(g, h, np.ones_like(h), np.full_like(h, 4000.0))], 60000, np.random.default_rng(1))
        assert len(T) > 5000
        assert (T[:, 3] <= 1.11 * T[:, 2]).all() and 0.6 * wide < np.median(T[:, 3]) <= wide
