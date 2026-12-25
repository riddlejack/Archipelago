"""Which monuments are lit up after dark (photocopy/floodlight.py)."""

from types import SimpleNamespace as NS

from photocopy import floodlight, kit as K


def block(x, tall):
    M = K.Kit()
    M.box((x, 0), (1, 0), (8, 8), 5, 5 + tall, K.STONE)
    return M


def test_high_ones_are_lit_and_low_ones_and_towers_of_glass_are_not():
    w = NS(data={})
    floodlight.add(w, "Some Cathedral", block(100, 60), 5)
    floodlight.add(w, "A bench", block(0, 2), 5)
    floodlight.add(w, "Burj Khalifa", block(0, 800), 5)
    (q,) = floodlight.rows(w)
    assert (q["x"], q["y"], q["high"]) == (100, 5, 60) and 11 < q["r"] < 13 and "name" not in q


def test_of_an_office_tower_only_the_crown():
    w = NS(data={})
    floodlight.add(w, "Empire State Building", block(0, 400), 5)
    assert floodlight.rows(w)[0]["y"] > 280


def test_no_more_than_the_viewer_looks_through():
    w = NS(data={})
    for i in range(40):
        floodlight.add(w, "", block(i * 100, 40), 5)
    F = floodlight.rows(w)
    assert len(F) == floodlight.MOST and max(q["x"] for q in F) < 1300, "the near ones first"


def test_a_towns_old_church_is_lit_and_its_houses_are_not():
    import shapely
    job = lambda seed, what=None, size=20, cc="IT": NS(tags=dict(cc=cc, look=what and NS(what=what)), ground=2.0, poly=shapely.box(0, 0, size, size), seed=seed)
    share = lambda **k: sum(floodlight.proud(job(s, **k), 20.0) for s in range(1300)) / 1300
    assert .6 < share(what="church") < .8 and share(what="castle") == 1 and share() == 0
    assert share(what="church", cc="US") < .4 and share(what="church", size=8) == 0, "no chapel by the road"
