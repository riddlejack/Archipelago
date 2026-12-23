"""The kits behind the website's drafts: where one is made, and which one a spot is given."""
from photocopy import kits


def test_places_have_names_of_their_own():
    p = kits.places()
    assert len({q[0] for q in p}) == len(p) > 300
    assert all(-90 < la < 90 and -180 <= lo <= 180 and k in ("city", "town", "suburb", "country", "wild") for _, la, lo, k in p)


def test_the_cyclades_are_told_from_the_rest_of_greece():
    assert kits._habit("GR", None, 36.46, 25.38)[0] == "cyclades"
    assert kits._habit("GR", None, 35.24, 24.81)[0] == kits._habit("GR", None, 37.98, 23.73)[0] == "greece"


def test_find_reads_a_row_of_runs():
    doc = dict(kits=["a", "b"], cells=dict(step=90, north=90, west=-180, rows=[[0, 1, 1, 3], [1, 4]]))
    assert kits.find(doc, 45, -100) == "a"
    assert kits.find(doc, 45, 10) == "b"
    assert kits.find(doc, -45, -100) == "b"


def test_a_tall_block_does_not_say_how_common_it_is():
    import numpy as np
    q = dict(where="centre", use="house", family="old", roof="flat", area=80)
    few = kits._few([q | dict(tall=False)] * 8 + [q | dict(family="grand", tall=True)] * 5, 4, np.random.default_rng(1))
    share = {f: sum(k["share"] for k in few if k["family"] == f) for f in ("old", "grand")}
    assert abs(share["old"] - 8 / 9) < 1e-6 and abs(share["grand"] - 1 / 9) < 1e-6
    assert "tall" not in few[0]


def test_an_island_of_cubes_has_no_third_floor():
    house = lambda floors, share, use="house": dict(where="street", use=use, family="cyclades", floors=floors, share=share)
    held = [house(1, .1) for _ in range(4)] + [house(2, .1) for _ in range(3)] + [house(3, .1) for _ in range(2)] + [house(3, .1, "church")]
    out = kits._low([dict(q) for q in held])
    assert max(q["floors"] for q in out if q["use"] == "house") == 2 and len(out) == 8
    assert abs(sum(q["share"] for q in out) - 1) < 1e-9
    assert kits._low(held[5:]) == held[5:]  # too few would be left
