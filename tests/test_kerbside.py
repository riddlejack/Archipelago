import numpy as np
import shapely

from photocopy import kerbside as K
from photocopy.sources.overture import Feature
from photocopy.trees import FIG, NAMES, OAK, ORANGE, PLANE, SHAPE, UMBRELLA


def tree(x, z, **tags):
    return Feature(shapely.Point(x, z), {"subtype": "tree", "source_tags": [("natural", "tree"), *((k.replace("__", ":"), v) for k, v in tags.items())]})


ROAD = [(shapely.LineString([(-100, 0), (100, 0)]), 4.0)]
PAVED = lambda x, z: np.abs(z) < 9


def test_names_people_give():
    assert K.known({"genus": "Platanus"}) == PLANE and K.known({"species": "Platanus x hispanica"}) == PLANE
    assert K.known({"genus": "Pinus", "species": "Pinus pinea"}) == UMBRELLA and K.known({"genus": "Quercus", "species": "Quercus ilex"}) == FIG
    assert K.known({"species:en": "London Plane"}) == PLANE and K.known({"leaf_type": "broadleaved"}) is None


def test_every_country_plants_something():
    town = np.full(len(NAMES), 1 / len(NAMES))
    for cc in [*K.STREETS, "US", "CN", "AU", "CA", "XX", None]:
        w = K.planted(cc, 40, 0, town)
        assert abs(w.sum() - 1) < 1e-6 and (w >= 0).all()
    assert K.planted("ES", 37.4, -6, town).argmax() == ORANGE and K.planted("US", 40.7, -74, town)[PLANE] > .1
    assert len(SHAPE) == len(NAMES)


def test_sizes_from_what_the_map_says():
    M, k = K.mapped([tree(0, 6, genus="Platanus", height="18 m", diameter_crown="10"), tree(9, 6, genus="Tilia", circumference="160"), tree(18, 6), tree(18.1, 6)])
    assert len(M) == 3 and k[2] == -1 and np.isnan(M[2, 2])
    assert M[0, 2] == 18 and M[0, 3] == 5 and 10 < M[1, 2] < 19


def test_a_named_street_keeps_its_kind_and_measured_height():
    rng = np.random.default_rng(1)
    F = [tree(x, 5.5, **({"genus": "Platanus"} if x < 0 else {})) for x in range(-80, 81, 10)]
    M, k = K.mapped(F)
    pick, share = K.streets(ROAD, M, k, K.planted("GB", 51.5, 0, np.ones(len(NAMES))), rng)
    assert pick[0] == PLANE and share[PLANE] > .3
    T = np.array([[-79, 6.5, 21, 5, OAK], [40, -4.2, 11, 3, OAK], [43, -4.4, 9, 3, OAK], [0, 60, 12, 4, OAK]], np.float32)
    out = K.line_up(T, ROAD, PAVED, pick, share, M, k, rng)
    first = out[np.hypot(out[:, 0] + 80, out[:, 1] - 5.5) < .1]
    assert len(first) == 1 and first[0, 2] == 21 and first[0, 4] == PLANE
    assert (out[:, 4] == PLANE).mean() > .6
    assert ((out[:, 0] == 0) & (out[:, 1] == 60)).any()  # a garden's tree stays where it was
    other = out[(out[:, 1] < 0)]
    assert len(other) == 1 and other[0, 1] < -4.8  # one of the two, behind the kerb


def test_no_roads_no_trees():
    none = np.zeros((0, 5), np.float32)
    M, k = K.mapped([])
    assert len(K.line_up(none, [], PAVED, *K.streets([], M, k, np.ones(len(NAMES)), np.random.default_rng(0)), M, k, np.random.default_rng(0))) == 0
