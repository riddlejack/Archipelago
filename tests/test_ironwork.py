"""Open ironwork told in a word, and landmarks seen from miles away."""
import json
import math

import numpy as np
import pytest

from photocopy import earth, things

TRUSS = {"is": "truss", "rings": [[0, 12, 12], [40, 6, 6], [100, 3, 3]], "panels": 8, "post": [.6, .3], "web": .25, "brace": "star"}
GIRDER = {"is": "girder", "corners": [[-10, 0, 0], [10, 0, 0], [9, 4, -1], [-9, 4, -1]], "fields": [6, 1], "rim": .4, "web": .2, "brace": "xx"}
ARCH = {"is": "arch", "at": [0, 1, 0], "radius": 20, "half": 60, "ring": 2, "cells": 12, "rim": .3, "web": .1, "deep": 3, "lean": .2, "spandrel": [25, 18, 14], "loops": 4}


def made(part, least=0):
    return things.make(things.check([dict({"of": "metal", "colour": "#7d6a58"}, **part)]), least)


@pytest.mark.parametrize("part", [TRUSS, GIRDER, ARCH], ids=lambda p: p["is"])
def test_ironwork_is_open_and_costs_little(part):
    k = made(part)
    M = np.array([m[:8] for m in k.members], float)
    assert np.isfinite(M).all() and 20 < len(M) and things.weight(k) < 12_000
    assert M[:, [3, 7]].max() < 1  # members, and no plates among them


def test_a_leg_stands_as_wide_as_it_is_told_and_bends_smoothly():
    M = made(TRUSS).members
    ends = np.array([q for m in M for q in (m[:3], m[4:7])], float)
    wide = lambda y: 2 * np.abs(ends[np.abs(ends[:, 1] - y) < .01, 0]).max()
    assert wide(0) == pytest.approx(12 - .6, abs=.05) and wide(100) == pytest.approx(3 - .3, abs=.05)
    posts = sorted({round(m[1], 2) for m in M if abs(m[5] - m[1]) > 4 and m[3] >= .29})
    assert len(posts) == 8 and all(b - a > d - c for a, b, c, d in zip(posts, posts[1:], posts[1:], posts[2:]))  # the higher the narrower, the lower its panels


def test_an_arch_leaves_its_opening_free():
    k = made(ARCH)
    P = np.array([*k.P, *(q for m in k.members for q in (m[:3], m[4:7]))], float)
    assert np.hypot(P[:, 0], P[:, 1] - 1)[P[:, 1] > 11].min() > 19.8
    assert P[:, 1].max() == pytest.approx(25, abs=.3)


@pytest.mark.parametrize("wrong", [{**TRUSS, "rings": [[0, 1, 1], [0, 1, 1]]}, {**GIRDER, "corners": [[0, 0, 0]]}, {**ARCH, "cells": 5000}, {**TRUSS, "brace": "knitted"}, {**TRUSS, "inner": "yes"}])
def test_nonsense_is_refused(wrong):
    with pytest.raises((earth.No, ValueError)):
        made(wrong)


def test_from_far_off_what_is_small_is_left_out():
    near, far = made(ARCH), made(ARCH, 2)
    assert 0 < len(far.members) < len(near.members)
    assert min(math.dist(m[:3], m[4:7]) for m in far.members) >= 2
    assert not made({"is": "block", "of": "stone", "size": [1, 1, 1]}, 2).P and made({"is": "block", "of": "stone", "size": [1, 9, 1]}, 2).P


def test_a_great_tower_stands_on_the_horizon_of_other_worlds(tmp_path):
    def place(name, lon, tall):
        f = tmp_path / "n48e002" / name / "place.json"
        f.parent.mkdir(parents=True)
        f.write_text(json.dumps({"photocopy": 1, "name": name, "at": [48.5, lon], "within": 100, "by": ["somebody"], "terms": "CC0-1.0", "touches": [
            {"thing": name, "at": f"48.5,{lon}", "instead": True, "why": "it stands there", "parts": [{"is": "block", "of": "stone", "colour": "#888888", "size": [20, tall, 20]}]},
            {"plant": "Olea europaea", "at": f"48.5,{lon}", "why": "beside it"}]}))
    place("tower", 2.5, 200)
    place("house", 2.501, 20)
    seen = lambda lon: [(t.get("thing"), t.get("_afar", False)) for t in earth.laid(48.5, lon, home=tmp_path)[0]]
    assert {("tower", False), ("house", False), (None, False)} == set(seen(2.51))
    assert seen(2.6) == [("tower", True)]  # 7 km away: the tower, and not its tree or its neighbour
    assert seen(2.8) == []  # 22 km
