"""Low growth and where it may not stand."""
import numpy as np


def test_no_shrub_grows_before_the_lens_of_a_view_that_was_found():
    from types import SimpleNamespace as NS
    from photocopy import plants
    from photocopy.raster import Grid
    g = Grid(32.0, 65, 0.0, 0.0)
    X, Z = g.centres()
    for told in (False, True):
        low = np.full((65, 65), 120, np.uint8)
        plants._before_the_lens(NS(grids=[g], data={"views": [dict(x=0.0, z=0.0, yaw=90.0, told=told)]}), low)
        gone = low == 251
        assert gone.any() != told
        if not told:
            assert low[np.hypot(X - 4, Z).argmin() // 65, np.hypot(X - 4, Z).argmin() % 65] == 251
            assert X[gone].min() > -2 and X[gone].max() < 9 and (low[X < -3] == 120).all() and (low[X > 10] == 120).all()


def test_no_shrub_grows_up_through_a_low_bridge():
    """One stood in the lane at Nuremberg."""
    from photocopy import plants
    from test_bridges import BRIDGE, laid, road, valley
    w = valley([road([(-100, 0), (-30, 0)]), road([(-30, 0), (30, 0)], road_flags=BRIDGE), road([(30, 0), (100, 0)])])
    laid(w)
    low = np.full((400, 400), 40, np.uint8)
    plants.under_decks(w, low)
    at = lambda x, z: low[int(z + 200), int(x + 200)]
    assert at(-28, 0) == at(28, 3) == 255 and at(-28, 5.5) == 251  # by its ends the deck lies close over the bank, and none leans over the railing there
    assert at(0, 0) == at(-28, 9) == at(-40, 0) == 40  # high over the river the ground is as it was
    w.data["bridges"] = []
    plants.under_decks(w, low := np.full((400, 400), 40, np.uint8))
    assert (low == 40).all()


def test_no_measured_bush_on_turf_far_over_the_last_trees():
    """Seceda's grazed ridge had a hedge of alpenrose, from a map of heights made of satellite pictures."""
    from types import SimpleNamespace as NS
    from photocopy import plants
    from photocopy.surface import GRASS, SCRUB
    k = np.full((40, 40), GRASS, np.uint8)
    k[:, 20:] = SCRUB
    for high, gone in ((2500.0, True), (2200.0, False)):
        low = np.zeros((20, 20), np.uint8)
        low[4, 4] = low[4, 15] = 130
        low[8, 4] = 255
        w = NS(frame=NS(lat=46.60, lon=11.73), data={"classes": [k]}, ground=[np.full((20, 20), high)])
        assert plants.above_the_shrubs(w, low) == gone
        assert (low[4, 4] == 0) == gone and low[4, 15] == 130 and low[8, 4] == 255
