"""What bridges are put together from: members and solids, packed for the page and taken apart again for exports."""
from types import SimpleNamespace

import numpy as np
import pytest

from photocopy import bridges, greats, kit, spans
from photocopy.bridges import FAMOUS, Bridge
from photocopy.buildings import ACCENT, BLANK, TRIM
from photocopy.facades import FAMILIES


def bridge(L=1960.0, half=13.7, **more):
    s = np.linspace(0, L, 80)
    c = np.column_stack([s * .6, s * .8])
    n = np.tile([-.8, .6], (80, 1))
    more = {"water": 0.0, "on": (s > 320) & (s < L - 320)} | more
    return Bridge(s=s, c=c, n=n, half=np.full(80, half), y=np.full(80, 70.0), low=np.where(more["on"], -12.0, 20.0), road=(-half + 2, half - 2), name="", tags={}, kind="suspension", more=more)


def facts(name):
    return {k: v for rx, _, f in FAMOUS if rx == name for k, v in f.items() if k != "kind"}


def built(b, make=None):
    M = kit.Kit(kit.skins(spans.family(b, "us_west", FAMILIES["church"])), b.more.get("water"))
    (make or greats.suspension)(M, b, "us_west", np.random.default_rng(1))
    return M


def test_every_corner_knows_what_it_is_made_of():
    from photocopy import ornament
    M = kit.Kit({BLANK: (kit.ROCK, "#808080", .5), TRIM: (kit.GOLD, "#c9962f", 0)})
    M.box((0, 0), (1, 0), (1, 1), 0, 1, BLANK)
    ornament.lathe(M, (5, 5), [(1, 0), (.5, 2)], 8, TRIM)  # it adds its corners by itself
    M.box((9, 9), (1, 0), (1, 1), 0, 1, BLANK)
    assert len(M.P) == len(M.S) == len(M.C) == len(M.G) == len(M.F)
    assert M.S[-1] == kit.ROCK and kit.GOLD in M.S


@pytest.mark.parametrize("name", ["golden gate bridge", "brooklyn bridge", "manhattan bridge", "forth road"])
def test_hangers_reach_from_cable_to_deck(name):
    f = facts(name)
    b = bridge(L=f["main"] + 2 * f["side"] + 60, **f)
    M = built(b)
    ropes = [m for m in M.members if m[8] == kit.ROPE and abs(m[0] - m[4]) + abs(m[2] - m[6]) < 1e-6]
    assert len(ropes) > 100
    low, high = min(min(m[1], m[5]) for m in ropes), max(max(m[1], m[5]) for m in ropes)
    assert 70 - 1 < low < 70 + 8 and high < 70 + f["tower"] + 1
    P = np.asarray(M.P)
    assert P[:, 1].max() == pytest.approx(70 + f["tower"], rel=.12)
    assert P[:, 1].min() >= -18  # its feet stand in the bed, not far under it


def test_packed_and_taken_apart():
    M = built(bridge(**facts("golden gate bridge")))
    m = kit.pack(M)
    assert m["spans"][:, 1].sum() == len(m["index"].ravel()) and m["groups"][:, 1].sum() == len(m["members"])
    for a, n, *_ in m["groups"]:  # the viewer leaves off the thinnest from the end
        q = m["members"][int(a):int(a + n)]
        w = np.maximum(q[:, 3], q[:, 7])
        assert int(_[0]) == 2 or (np.diff(w) <= 1e-6).all()
    P, T, C = kit.solid(m, .5)
    assert T.max() < len(P) == len(C) and np.isfinite(P).all()
    assert (C[:, 0] > 2 * C[:, 1]).mean() > .7  # its red stays red


def test_a_bar_turns_the_way_it_is_told():
    M = kit.Kit({ACCENT: (kit.PLATE, "#ff0000", 0)})
    M.bar((0, 0, 0), (0, 0, 10), 1, 4)
    M.bar((20, 0, 0), (20, 0, 10), 1, 4, up=(1, 0, 0))
    P, _, _ = kit.solid(kit.pack(M), .1)
    a, b = P[P[:, 0] < 10], P[P[:, 0] > 10]
    assert np.ptp(a, 0) == pytest.approx([1, 4, 10], abs=1e-4) and np.ptp(b, 0) == pytest.approx([4, 1, 10], abs=1e-4)


def test_known_decks_lie_the_right_way_round():
    b = bridge(**facts("golden gate bridge"))  # it runs south: walkers on the east, the bay's side
    greats.layout(b)
    east = [q for q in b.strips if (b.at(500, (q[0] + q[1]) / 2) - b.at(500))[0] > 0]
    assert any(q[3] == "foot" for q in east) and not any(q[3] == "cycle" for q in east)
    b.c, b.strips = b.c[::-1], None
    b.n = -b.n
    greats.layout(b)
    east = [q for q in b.strips if (b.at(500, (q[0] + q[1]) / 2) - b.at(500))[0] > 0]
    assert any(q[3] == "foot" for q in east)
    assert [q[0] for q in b.strips] == sorted(q[0] for q in b.strips)


def test_people_walk_over_the_cars_on_brooklyns_boards():
    f = facts("brooklyn bridge")
    b = bridge(L=f["main"] + 2 * f["side"] + 60, **f)
    w = SimpleNamespace(data={"bridges": [b]})
    cars, boards, *towers = bridges.pack(w)
    assert cars["road"] and "walk" not in cars and len(towers) == 2 and all(d["walk"] and d["road"] is None for d in [boards, *towers])
    p, q = (np.reshape(d["p"], (-1, 4)) for d in (cars, boards))
    assert np.allclose(q[:, 1] - p[:, 1], f["prom"], atol=.011) and q[:, 3].max() < 3 < p[:, 3].min()
    for d in towers:
        r = np.reshape(d["p"], (-1, 4))
        s = (r[:, 0] * .6 + r[:, 2] * .8)
        assert np.allclose(r[:, 1], 70 + f["prom"], atol=.02) and 0 < s.min() and s.max() < b.length
        assert np.abs(r[:, 0] * -.8 + r[:, 2] * .6).max() < .02 and r[0, 3] > 5


def test_the_golden_gate_is_walked_on_the_bays_side():
    b = bridge(**facts("golden gate bridge"))
    greats.layout(b)
    d, = bridges.pack(SimpleNamespace(data={"bridges": [b]}))
    assert 2.5 < d["foot"][1] - d["foot"][0] < 4 and (b.at(500, sum(d["foot"]) / 2) - b.at(500))[0] > 0


def test_a_lookout_is_level_and_hangs_from_the_rock():
    b = bridge(L=24.0, half=1.5, on=np.zeros(80, bool))
    b.road, b.kind, b.more = None, "lookout", {"juts": 1}
    b.low = np.interp(b.s, [0, 6, 7, 24], [70, 69, 50, 33])
    M = built(b, spans.lookout)
    y = [m[i] for m in M.members for i in (1, 5)]
    assert min(y) > 45 and max(y) < 72  # nothing reaches for the valley floor


def test_a_footprint_that_crosses_itself_still_gets_a_roof():
    from shapely.geometry import Polygon
    from photocopy import roofs

    bow = Polygon([(0, 0), (20, 0), (20, 8), (9, 8), (9, 20), (12, 20), (12, 14), (0, 21)])
    assert not bow.is_valid
    _, rects = roofs.wings(bow)
    assert rects and all(c > a and d > b for a, b, c, d in rects)


def test_a_world_with_stone_bridges_is_lent_two_stones(tmp_path):
    from photocopy import library
    from photocopy.spans import QUARRY

    known = {q["id"] for q in library.surfaces("masonry")["kinds"]}
    assert {k for pair in QUARRY.values() for k in pair} <= known
    lent, size = library.lend_surfaces("masonry", list(QUARRY["nyc"]), tmp_path, finest=True)
    assert [len(q["sizes"]) for q in lent["list"]] == [1, 1] and size < 2e6
    assert all((tmp_path / f).is_file() for q in lent["list"] for f in q["sizes"][0]["files"].values())
