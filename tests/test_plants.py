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


def test_no_measured_bush_far_over_the_last_trees():
    """Seceda's grazed ridge had a hedge of alpenrose, from a map of heights made of satellite pictures."""
    from types import SimpleNamespace as NS
    from photocopy import plants
    from photocopy.surface import GRASS, SCRUB
    k = np.full((40, 40), GRASS, np.uint8)
    k[:, 20:] = SCRUB
    # the Dolomites far over their woods and just over them; the puna, where tola grows; tundra, which has no last trees
    for lat, lon, high, turf, heath in ((46.60, 11.73, 2500.0, 0, 0), (46.60, 11.73, 2200.0, 130, 130), (-22.9, -67.8, 4500.0, 0, 130), (69.5, -148.6, 700.0, 130, 130)):
        low = np.zeros((20, 20), np.uint8)
        low[4, 4] = low[4, 15] = 130
        low[8, 4] = 255
        w = NS(frame=NS(lat=lat, lon=lon), data={"classes": [k]}, ground=[np.full((20, 20), high)])
        assert plants.above_the_shrubs(w, low) == (turf == 0) + (heath == 0)
        assert low[4, 4] == turf and low[4, 15] == heath and low[8, 4] == 255


def test_only_a_maples_leaf_has_points():
    """What lies under the trees has the shape of what grows there: no maple's leaves under a neem."""
    from types import SimpleNamespace
    from photocopy import plants, trees
    T = np.zeros((4, 12), np.float32)
    T[:, 5], T[:, 4], T[:, 11] = trees.OAK, 3., [0, 0, 1, 1]
    w = SimpleNamespace(data={"trees": T, "library": ["azadirachta-indica", "acer-platanoides"]})
    assert plants.lobed(w) == [.5, 0.]
    w.data["library"] = ["azadirachta-indica", "quercus-robur"]
    assert plants.lobed(w) == [0., .5]
    T[:, 11] = -1  # trees without a kind of their own
    assert plants.lobed(w) == [0., 1.]
