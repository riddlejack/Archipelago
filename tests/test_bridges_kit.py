"""What bridges are put together from: members and solids, packed for the page and taken apart again for exports."""
from functools import lru_cache
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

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


@lru_cache(None)
def standing(name):
    """A great bridge, and what it is built of: it takes half a minute, so the tests that only look at it share one."""
    if name == "tower bridge":
        b = bridge(L=326.0, half=9.0, piers=[125.0, 213.0], **facts(name))
        return b, built(b, greats.tower_bridge)
    b = bridge(**facts(name))
    return b, built(b)


def test_a_great_bridge_drawn_road_by_road_stands_once():
    from dataclasses import replace

    from photocopy.bridges import _once
    def road(v, back=False, **more):
        b = replace(bridge(L=1880.0, **facts("manhattan bridge"), **more), name="Manhattan Bridge")
        b.c = b.c + b.n * v
        b.more["half"] = 18.1
        if back:
            b.c, b.n = b.c[::-1], -b.n
        return b

    left, middle, right = road(-11, seen=True), road(0, seen=True), road(11, back=True)
    other = replace(bridge(L=1960.0, main=486), name="Brooklyn Bridge")
    B = [left, right, other, middle]
    _once(B)
    assert len(B) == 2 and B[0] is other and B[1] is middle
    assert np.isclose(middle.y[40], 70 - 6.1) and np.isclose(middle.y[0], 70)  # the laser saw the upper roads
    assert np.isclose(other.y[40], 70)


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


def test_one_can_walk_round_the_towers_of_tower_bridge():
    b = bridge(L=320.0, half=9.2, build="tower bridge", piers=[205.0, 122.0])
    _, *lids = bridges.pack(SimpleNamespace(data={"bridges": [b]}))
    for d, at in zip(lids, (122, 205), strict=True):
        r = np.reshape(d["p"], (-1, 4))
        assert d["walk"] and np.allclose(r[1, [0, 2]], b.at(at), atol=.01) and (r[:, 1] < 70 - .3).all() and r[0, 3] == pytest.approx(20.2)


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


def test_nothing_crosses_brooklyns_walk():
    """No beam lies between a walker's shins and hat anywhere on the boards, nor where they go round a tower."""
    b, M = standing("brooklyn bridge")
    towers, floor = spans._main(b, .22, 1300)[:2], 70 + b.more["prom"]
    m = np.array([[*q[:3], *q[4:7]] for q in M.members if q[8] in (kit.BOX, kit.LACED, kit.OPEN, kit.ROLLED)], float)
    p = m[:, None, :3] + (m[:, None, 3:] - m[:, None, :3]) * np.linspace(0, 1, 41)[None, :, None]
    s, v = p[..., 0] * .6 + p[..., 2] * .8, np.abs(p[..., 0] * -.8 + p[..., 2] * .6)
    near = np.min([np.abs(s - t) for t in towers], 0) < 12.9
    body = (p[..., 1] > floor + .3) & (p[..., 1] < floor + 1.9)
    assert not (body & (v < 2.5)).any()
    assert not (body & near & (v < 6.1)).any()


def test_brooklyns_beams_show_over_the_rail():
    """From the walk one looks out over steel beams that lie across both roads every few metres, not over open sky."""
    b, M = standing("brooklyn bridge")
    floor = 70 + b.more["prom"]
    m = np.array([[*q[:3], *q[4:7], q[7]] for q in M.members if q[8] == kit.ROLLED], float)
    v = np.abs(m[:, [0, 3]] * -.8 + m[:, [2, 5]] * .6)
    over = m[(np.abs(v.min(1) - 3.1) < .1) & (np.abs(v.max(1) - 13.2) < .1) & (m[:, 1] > floor)]
    s = np.unique(np.round(over[:, 0] * .6 + over[:, 2] * .8, 1))
    assert len(s) > 150 and np.median(np.diff(s)) < 5
    eye, rail = floor + 1.7, floor + .95  # the sight line over the inner truss
    assert (over[:, 4] + over[:, 6] / 2 > eye - (eye - rail) * 13.2 / 3.1).all()


def test_round_shafts_say_how_far_round_they_go():
    """The shader lays their stones by it. Flat walls, and shafts of eight sides, say nothing."""
    from photocopy import ornament
    out = {}
    for sides in (28, 8):
        M = kit.Kit(kit.skins(FAMILIES["church"]))
        ornament.lathe(M, (0, 0), [(1.7, 0), (1.7, 9)], sides, BLANK)
        M.face([(5, 0, 0), (9, 0, 0), (9, 4, 0), (5, 4, 0)], (0.0, 0.0, 1.0), BLANK)
        out[sides] = kit.pack(M)
    a, p = out[28]["arc"], out[28]["position"]
    turned = np.hypot(p[:, 0], p[:, 2]) < 2
    assert (a[turned] > -1e5).all() and (a[~turned] < -1e5).all()
    assert np.ptp(a[turned]) == pytest.approx(2 * np.pi * 1.7, rel=.01)
    assert (out[8]["arc"] < -1e5).all()


def test_tower_bridges_arch_is_as_wide_all_the_way_round():
    b = bridge(L=244.0, half=9.0, **facts("tower bridge"))
    b.kind = "suspension"
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    rim = np.array([(6.6 * np.cos(t), 2 + 6.6 * np.sin(t)) for t in np.linspace(0, np.pi, 31)])
    greats._moulded_arch(M, greats.Place(b, 80), 1, 5.35, rim)
    P, at = np.array(M.P), greats.Place(b, 80)
    v, h = (P - at(0, 0, 0)) @ np.array([at.n[0], 0, at.n[1]]), P[:, 1] - at.y
    out = np.hypot(v, h - 2)[h > 2.2]
    for edge in (6.6 + 1.10, 6.6 + 1.24, 6.6 + 1.32):  # the hood's edges keep their distance from the opening
        assert (np.abs(out - edge) < .02).sum() > 100


def test_tower_bridges_windows_lie_open():
    """The glass of a tower's great windows lies back in its walls, and nothing but its own mullions stands before it."""
    from photocopy.buildings import GLASS
    b = bridge(L=244.0, half=9.0, **facts("tower bridge"))
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    greats._london_tower(M, b, 80.0, 9.0)
    P, I = np.array(M.P), np.array(M.T)
    K, T, at = np.array(M.K)[I[:, 0]], P[I], greats.Place(b, 80.0)
    side = np.array([[at.d[0], 0, at.d[1]], [0, 1, 0], [at.n[0], 0, at.n[1]]])
    T = (T - at(0, 0, 0)) @ side.T
    N = np.array(M.N)[I[:, 0]] @ side.T
    seen = 0
    for axis, other in ((0, 2), (2, 0)):
        for f in (1, -1):
            flat = (np.ptp(T[:, :, axis], axis=1) < .01) & (N[:, axis] * f > .5)
            glass, wall = T[flat & (K == GLASS)], T[flat & (K == BLANK)]
            for t in glass[(glass[:, :, axis].mean(1) * f > 3) & (glass[:, :, 1].min(1) > 8) & (glass[:, :, 1].max(1) < 47)]:  # (what is higher stands behind the gables)
                c = t.mean(0)
                q = wall[(wall[:, :, axis].mean(1) * f > c[axis] * f)][:, :, [other, 1]] - c[[other, 1]]
                x = [q[:, i, 0] * q[:, (i + 1) % 3, 1] - q[:, i, 1] * q[:, (i + 1) % 3, 0] for i in range(3)]
                assert not (np.all(np.array(x) > 1e-9, 0) | np.all(np.array(x) < -1e-9, 0)).any(), (axis, f, c)
                seen += 1
    assert seen > 40


def test_the_river_arch_has_its_castings_on_the_river_side_only():
    b = bridge(L=244.0, half=9.0, **facts("tower bridge"))
    at = greats.Place(b, 80.0)
    for river in (1, -1):
        M = kit.Kit(kit.skins(FAMILIES["church"]))
        greats._london_tower(M, b, 80.0, 9.0, river)
        P = np.array(M.P, float)[[c == greats.TURQUOISE.lower() for c in M.C]] - at(0, 0, 0)
        along, across = P @ np.array([at.d[0], 0, at.d[1]]), P @ np.array([at.n[0], 0, at.n[1]])
        assert len(P) and (along * river > 5).all() and P[:, 1].min() > 7.5 and P[:, 1].max() < 11.6
        assert (across > 5).any() and (across < -5).any() and (np.abs(across) > 5.8).all()


def test_tower_bridges_piers_have_no_slit():
    """From the river's bed to the road, the pier's round nose is stone at every height."""
    b = bridge(L=244.0, half=9.0, **facts("tower bridge"))
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    greats.tower_bridge(M, b, "britain", np.random.default_rng(1))
    at = greats.Place(b, .385 * 244.0)
    T = np.array(M.P, float)[np.array(M.T)] - at(0, 0, 0)
    across, along, up = T @ np.array([at.n[0], 0, at.n[1]]), T @ np.array([at.d[0], 0, at.d[1]]), T[:, :, 1]
    nose = (across.min(1) > 9 + 15) & (np.abs(along).max(1) < 9)
    for h in np.arange(-4.9, -.4, .1):
        assert ((up[nose].min(1) <= h) & (up[nose].max(1) >= h)).any(), h


def test_brooklyns_slots_have_ropes_in_them():
    """Every slot cut into the boards round a tower has a rope through it."""
    b, M = standing("brooklyn bridge")
    ropes = np.array([[*q[:3], *q[4:7]] for q in M.members if q[8] == kit.ROPE], float)
    dark = np.array(M.P, float)[[c == "#0f0e0c" for c in M.C]]
    slots = np.array([q.min(0) + np.ptp(q, 0) / 2 for q in dark.reshape(-1, 4 * 4 + 2 * 3, 3)])  # four sides and a lid of two triangles each
    assert len(slots) > 8
    d = ropes[:, 3:] - ropes[:, :3]
    for c in slots:
        u = np.clip(((c - ropes[:, :3]) * d).sum(1) / (d * d).sum(1), 0, 1)
        assert np.linalg.norm(ropes[:, :3] + d * u[:, None] - c, axis=1).min() < .05


def test_brooklyns_cables_go_through_their_towers():
    """Where a great cable meets a tower there is a round opening in the stone a hand wider than itself, and it runs on through to the other side."""
    b, M = standing("brooklyn bridge")
    dark = np.array(M.P, float)[[c == "#14120f" for c in M.C]]
    m = np.array([[*q[:3], *q[4:7]] for q in M.members if q[8] == kit.CABLE], float)
    d = m[:, 3:] - m[:, :3]
    holes = []
    for q in dark:
        if not any(np.linalg.norm(q - c[0]) < 1 for c in holes):
            holes.append(dark[np.linalg.norm(dark - q, axis=1) < 1])
    assert len(holes) == 2 * 4 * 2  # two towers, four cables, either face
    for q in holes:
        c = (q.min(0) + q.max(0)) / 2
        u = np.clip(((c - m[:, :3]) * d).sum(1) / (d * d).sum(1), 0, 1)
        assert np.linalg.norm(m[:, :3] + d * u[:, None] - c, axis=1).min() < .08
        assert np.ptp(q[:, 1]) < b.more["cable"] + .4


def test_brooklyns_stays_are_tied_to_the_hangers_they_cross():
    b, M = standing("brooklyn bridge")
    ropes = [q for q in M.members if q[8] == kit.ROPE]
    up = np.array([[*q[:3], *q[4:7]] for q in ropes if abs(q[1] - q[5]) > 3 * np.hypot(q[0] - q[4], q[2] - q[6]) and abs(q[3] - .048) < 1e-6], float)
    ties = np.array([np.mean([q[:3], q[4:7]], 0) for q in M.members if q[8] == kit.ROD and abs(q[3] - .085) < 1e-6], float)
    assert len(ties) > 1000
    d = up[:, 3:] - up[:, :3]
    for c in ties[::37]:
        u = np.clip(((c - up[:, :3]) * d).sum(1) / (d * d).sum(1), 0, 1)
        assert np.linalg.norm(up[:, :3] + d * u[:, None] - c, axis=1).min() < .03


def test_smooth_and_rough_stone_share_their_courses():
    """The page lays courses by sums that greats.bed and greats.butts repeat: the same numbers must stand in both, and stones end where joints are."""
    page = (Path(__file__).parents[1] / "viewer/src/bridges.ts").read_text()
    for number in ("0.381966", "0.2173", "0.2360679", "0.5449", "0.7549", "0.3247", "const BESIDE = 2,"):
        assert number in page
    for lo, hi in ((-3.0, 40.0), (100.2, 101.0)):
        q = greats.beds(lo, hi, .68)
        assert q[0][1] <= lo and q[-1][2] >= hi and all(a[2] == b_[1] and .3 < a[2] - a[1] < 1.05 for a, b_ in zip(q, q[1:]))
    b, M = standing("brooklyn bridge")
    at = greats.Place(b, spans._main(b, .22, 1300)[0])
    P = np.array(M.P, float)[[abs(g - greats.BESIDE - .68) < 1e-6 for g in M.G]]
    cheek = P[(np.abs(np.abs((P[:, [0, 2]] - at.c) @ at.n) - 1.9) < 1e-3) & (P[:, 1] > at.y + 2) & (P[:, 1] < at.y + 24)]
    feet = {round(y, 3) for k in greats.beds(at.y, at.y + 26, .68) for y in k[1:]}
    assert {round(float(y), 3) for y in cheek[:, 1]} <= feet
    far = np.abs((cheek[:, [0, 2]] - at.c) @ at.d)
    assert far.min() > 8.1 - .95  # the smooth stones run to the corners, where the rough ones begin


def test_brooklyns_cables_lean_in_to_the_middle_of_their_piers():
    b, M = standing("brooklyn bridge")
    t0, t1, _ = spans._main(b, .22, 1300)
    mid, bay = b.more["gate"][2:]
    m = np.array([[*q[:3], *q[4:7]] for q in M.members if q[8] == kit.CABLE], float)
    p = m[:, :3] - np.array([*b.at(t0), 0])[[0, 2, 1]]
    d = greats.Place(b, t0)
    along, across = p[:, [0, 2]] @ d.d, np.abs(p[:, [0, 2]] @ d.n)
    there = across[np.abs(along) < 5]
    R = np.array([[*q[:3], *q[4:7]] for q in M.members if q[8] in (kit.ROPE, kit.CABLE)], float)
    small = np.array([np.mean([q[:3], q[4:7]], 0) for q in M.members if q[8] == kit.ROD and abs(q[3] - .095) < 1e-6 and np.linalg.norm(np.subtract(q[:3], q[4:7])) < .5], float)
    assert len(small) > 100
    D = R[:, 3:] - R[:, :3]
    for c in small[::23]:  # every socket and clamp has a rope in it
        u = np.clip(((c - R[:, :3]) * D).sum(1) / (D * D).sum(1), 0, 1)
        assert np.linalg.norm(R[:, :3] + D * u[:, None] - c, axis=1).min() < .06
    assert len(there) and np.all((there < mid) | (there > mid + bay))  # in stone, and not in an opening
    assert np.abs(across[np.abs(along - (t1 - t0) / 2) < 8][:, None] - b.more["planes"]).min(1).max() < .1


def test_boards_lie_with_the_slope_of_the_deck():
    """Where a deck climbs, the tops of the boards make one surface and no stair."""
    b = bridge(**facts("brooklyn bridge"))
    b.y = 70 + b.s * .03
    m = [q for q in built(b).members if q[8] == kit.PLANK]
    only = kit.Kit({})
    only.members = m
    P, _, _ = kit.solid(kit.pack(only), .05)
    P = P.reshape(-1, 8, 3)
    s = P[..., 0] * .6 + P[..., 2] * .8
    over = P[..., 1] - b.deck(s.ravel()).reshape(s.shape)  # how high each corner is over the deck
    assert len(P) > 5000
    assert np.abs(np.sort(over, 1)[:, 4:] - np.sort(over, 1)[:, 7:]).max() < 1e-3  # four corners of each on it, from edge to edge
    assert np.ptp(over.max(1)) < 5e-3


def test_tower_bridge_keeps_its_parts_where_they_belong():
    """The arched girders hang under the opening span and nowhere else, and no parapet or rail runs through a tower."""
    from photocopy.greats import NAVY
    b, M = standing("tower bridge")
    navy = int(NAVY[1:], 16)
    m = np.array([[*q[:3], *q[4:7], q[8], int(q[9][1:], 16) if isinstance(q[9], str) else q[9]] for q in M.members], float)
    s, y = m[:, [0, 3]] * .6 + m[:, [2, 5]] * .8, m[:, [1, 4]] - 70
    girders = (y.min(1) < -2.2) & (y.min(1) > -7) & (m[:, 6] == kit.BOX)
    assert girders.sum() > 50 and s[girders].min() > 125 + 9 and s[girders].max() < 213 - 9
    rails = (m[:, 7] == navy) & (y.min(1) > -.3) & (y.max(1) < 1.7)
    assert rails.sum() > 300
    for t in (125, 213):
        assert not ((s[rails].min(1) < t + 9) & (s[rails].max(1) > t - 9)).any()


def test_tower_bridge_carries_two_lanes_either_side_of_its_middle():
    b = bridge(L=326.0, half=9.0, piers=[125.0, 213.0], **facts("tower bridge"))
    greats.layout(b)
    road = [q for q in b.strips if q[3] == "cars"]
    assert b.road == (-5.33, 5.33) and [q[:2] for q in road] == [b.road] and road[0][4] == (1, 1)
    assert all(abs(q[0]) <= 9 and abs(q[1]) <= 9 for q in b.strips)


def test_a_pier_mapped_as_land_keeps_its_ring():
    b = bridge(water=0.0, **{k: v for k, v in facts("golden gate bridge").items()})
    b.more["on"] = b.s > 300  # one tower near the shore, the other far out
    towers = spans._main(b, .22, 1300)[:2]
    was = sum(abs(p[1] - 4.6) < .01 for p in built(b).P)
    b.more["on"][int(np.abs(b.s - towers[1]).argmin())] = False
    assert was > 0 and sum(abs(p[1] - 4.6) < .01 for p in built(b).P) == was


def test_brooklyns_capitals_end_in_the_broadest_slab():
    """Nothing but the flags and the rails stands above the slab, and no course of the tower reaches as far out."""
    f = facts("brooklyn bridge")
    M = built(bridge(L=f["main"] + 2 * f["side"], **f))
    P, S = np.asarray(M.P, float), np.asarray(M.S)
    P = P[np.isin(S, (kit.STONE, kit.ROCK)) & (P[:, 0] * .6 + P[:, 2] * .8 < f["side"] + f["main"] / 2)]  # one tower
    s, high = P[:, 0] * .6 + P[:, 2] * .8, P[:, 1].max()
    broad = lambda y0, y1: np.ptp(s[(P[:, 1] > y0) & (P[:, 1] < y1)])
    assert broad(high - 1.4, high + .1) > broad(high - 5.4, high - 3) + 1  # (its top slopes a little)
    assert broad(high - 1.4, high + .1) > broad(80, high - 8)


def test_the_golden_gate_has_its_handrail_and_its_barrier():
    b, M = standing("golden gate bridge")
    m = np.array([[*q[:3], *q[4:7], q[3], q[8]] for q in M.members], float)
    mid = (m[:, :3] + m[:, 3:6]) / 2
    side, over = mid[:, 0] * -.8 + mid[:, 2] * .6, mid[:, 1] - 70
    rail = (np.abs(np.abs(side) - 13.56) < .1) & (np.abs(over - 1.35) < .03) & (m[:, 7] == kit.BOX)
    for e in (1, -1):
        assert (rail & (side * e > 0)).sum() > 200
    box = (np.abs(side) < .05) & (over > .05) & (over < .9) & (m[:, 7] == kit.BAR)
    assert box.sum() > 5000 and np.linalg.norm(m[box, :3] - m[box, 3:6], axis=1).max() < 1.05


def test_the_shrines_at_tower_bridges_arches_leave_the_way_open():
    """Carved houses stand at the feet of the arches, beside the road and the pavements and not on them."""
    b, M = standing("tower bridge")
    P, S = np.asarray(M.P, float), np.asarray(M.S)
    s, v, h = P[:, 0] * .6 + P[:, 2] * .8, P[:, 0] * -.8 + P[:, 2] * .6, P[:, 1] - 70
    front = (S == kit.STONE) & (np.abs(s - 125) > 5.8) & (np.abs(s - 125) < 6.5) & (h > .8) & (h < 5) & (np.abs(v) < 8.3)  # standing out from the wall
    assert front.sum() > 100 and np.abs(v[front]).min() > 6.5
    # and nothing stands in their niches: the hood of the great arch once ran down through them
    K = np.array([(a, b, 24 - a - b) for a, b in np.ndindex(25, 25) if a + b < 25]) / 24
    T = np.asarray(M.T)
    T = T[(np.abs(s[T] - 125) < 7).all(1) & (h[T].min(1) < 2.6) & (h[T].max(1) > .7)]
    at = lambda q: np.einsum("kc,tc->tk", K, q[T])
    s, v, h = np.abs(at(s) - 125) - 5.35, np.abs(np.abs(at(v)) - 7.42), at(h)
    there = (v < .29) & (h > .95) & (h < 2.2)
    assert (there & (s > .1) & (s < .3)).any() and not (there & (s > .42) & (s < .54)).any()


def test_the_stones_of_neighbouring_rings_leave_no_gap():
    """Each ring's joints lie over the middles of the next one's stones: straight ones would part from each other there."""
    b, M = bridge(L=244.0, half=9.0, **facts("tower bridge")), kit.Kit(kit.skins(FAMILIES["church"]))
    rim = np.array([(6.6 * np.cos(t), 2 + 6.6 * np.sin(t)) for t in np.linspace(0, np.pi, 31)])
    greats._moulded_arch(M, greats.Place(b, 80), 1, 5.35, rim)
    P, at = np.array(M.P), greats.Place(b, 80)
    P -= at(0, 0, 0)
    q, out = np.column_stack([P @ np.array([at.n[0], 0, at.n[1]]), P[:, 1]])[M.T], (P @ np.array([at.d[0], 0, at.d[1]]) - 5.35)[M.T]
    stones = shapely.polygons(q[(np.abs(out - .085) > 1e-6).any(1)])  # (all but the mortar behind them)
    stones = shapely.union_all(stones[shapely.area(stones) > 1e-7].tolist(), grid_size=1e-5)
    ring = shapely.Polygon(np.vstack([rim * 1 + (rim - (0, 2)) / 6.6 * .02, (rim + (rim - (0, 2)) / 6.6 * 1.03)[::-1]])).intersection(shapely.box(-9, 3, 9, 12))
    assert ring.difference(stones.buffer(.004)).area < .01  # .005 m between two of them is a joint


def test_brooklyns_roads_end_against_steel():
    """No pavement and no stone kerb lies along them, as along a street's."""
    from photocopy.spans import FLAGS
    laid = []
    M = SimpleNamespace(face=lambda *a, **k: None)
    for name in ("brooklyn bridge", "golden gate bridge"):
        b = bridge(L=1054.0, **({"half": 13.7} | facts(name)))
        b.road = (-9.4, 9.4)
        kinds, was = [], spans.lie
        spans.lie = lambda M, b, s, v0, v1, dy, kind, **k: kinds.append(kind)
        stood, spans.stand = spans.stand, lambda *a, **k: kinds.append(a[6])
        try:
            spans.floor(M, b, "US")
        finally:
            spans.lie, spans.stand = was, stood
        laid.append(FLAGS in kinds)
    assert laid == [False, True]


def test_tower_bridges_high_walks_have_one_cross_to_a_bay():
    """Counted on photographs from the river: thirty-two panels along the foot of each side, and over every one of them one wide cross."""
    b, M = standing("tower bridge")
    ends = np.array([[*m[:3], *m[4:7]] for m in M.members], float)
    h0, h1 = ends[:, 1] - 70, ends[:, 4] - 70
    leaning = (np.minimum(h0, h1) > 32.6) & (np.maximum(h0, h1) < 35.2) & (np.abs(h1 - h0) > 2.1) & (np.abs(h1 - h0) < 2.5) & (np.hypot(ends[:, 0] - ends[:, 3], ends[:, 2] - ends[:, 5]) > .5)
    assert leaning.sum() / (4 * 2) == 40  # four sides, two ways (this one spans 77 m, the real one 61)



def test_openings_cut_in_a_gable_let_light_through():
    """Even an outline of three corners keeps its hole, and the sides of the hole look into it."""
    M = kit.Kit({greats.TRIM: (kit.STONE, "#aaaaaa", 0)})
    gable = shapely.Polygon([(-1, 0), (1, 0), (0, 2)])
    hole = greats.foils(0, .7, .3, 3, np.pi / 2)
    greats.pierced(M, lambda x, y, z: (x, y, z), (0, 0, 1), gable.difference(hole), .5, .2)
    P, T, N = np.array(M.P), np.array(M.T), np.array(M.N)
    front = np.abs(N[T[:, 0], 2]) > .9
    a = P[T[front]]
    area = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1).sum() / 2
    assert abs(area - (gable.area - hole.area)) < 1e-3
    side = P[T[~front]].mean(1)
    near = np.hypot(side[:, 0], side[:, 1] - .7) < .35
    into = -(side[:, 0] * N[T[~front]][:, 0, 0] + (side[:, 1] - .7) * N[T[~front]][:, 0, 1])
    assert near.any() and into[near].mean() > 0


def test_tower_bridges_hangers_land_behind_the_parapet():
    b, M = standing("tower bridge")
    m = np.array([[*q[:3], *q[4:7], q[3], q[8]] for q in M.members], float)
    v = m[:, 0] * -.8 + m[:, 2] * .6
    high, up = np.abs(m[:, 4] - m[:, 1]), np.hypot(m[:, 0] - m[:, 3], m[:, 2] - m[:, 5]) < .01
    rods = (m[:, 7] == kit.ROD) & up & (high > 3) & (np.abs(m[:, 6] - greats.HANGER) < .01)
    assert rods.sum() > 30 and np.abs(v[rods]).max() < 8.7  # the parapet stands at 9
    assert m[rods][:, [1, 4]].min() >= 70  # and none hangs down over the edge


def test_the_galata_bridge_has_a_floor_beneath_and_an_opening():
    from photocopy import galata
    b = bridge(L=490.0, half=21.0, **{k: v for k, v in facts("galata (bridge|k[öo]pr)").items() if k not in ("half", "road")})
    b.low = np.full(80, -12.0)
    b.more["on"] = np.full(80, True)
    b.y = np.full(80, 3.0)
    galata.profile(b)
    assert np.isclose(b.y[[0, -1]], 3.0).all() and 8 < b.deck(245) < 9
    M = built(b, greats.MAKE["galata"])
    P = np.asarray(M.P)
    s = (P[:, [0, 2]] - b.c[0]) @ [.6, .8]
    under = (P[:, 1] > .5) & (P[:, 1] < 4)
    assert under[np.abs(s - 245) < 38].sum() == 0 and under[np.abs(s - 120) < 30].sum() > 500  # ships pass in the middle, and beside it people eat
    assert P[:, 1].max() > b.deck(245) + 9  # the towers


def test_golden_gates_struts_have_eleven_folds():
    """Counted on photographs from its footway: ten or eleven points show on either face of a cross beam, under two metres apart."""
    b = bridge(L=2737.0, **facts("golden gate bridge"))
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    t0 = 600.0
    greats.deco_tower(M, b, t0, 152.0, 13.7, -70.0, -67.0, dict(b.more))
    at = greats.Place(b, t0)
    P = np.array(M.P, float) - at(0, 0, 0)
    along, across = P @ np.array([at.d[0], 0, at.d[1]]), P @ np.array([at.n[0], 0, at.n[1]])
    there = (P[:, 1] > .23 * 152) & (P[:, 1] < .30 * 152) & (np.abs(across) < 9.4) & (along > 0)
    ridge = there & (along > along[there].max() - .02)
    assert len(np.unique(across[ridge].round(1))) in (10, 11)  # (the outermost may lie behind a leg's edge)


def test_manhattan_bridges_middle_bay_has_pointed_arches():
    """Above the road and below it a tall opening with a point: nothing crosses it, its ribs meet highest in the middle, and globes top it at the published 102 m."""
    b = bridge(L=1880.0, **facts("manhattan bridge"))
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    more = dict(b.more)
    t0 = 730.0
    greats.lattice_tower(M, b, t0, more["tower"], more["planes"], -45.0, -45.0, more)
    at = greats.Place(b, t0)
    assert 56 < max(p[1] for p in M.P) - at.y < 60
    ends = [(np.subtract(q[:3], at(0, 0, 0)), np.subtract(q[4:7], at(0, 0, 0))) for q in M.members]
    n = np.array([at.n[0], 0, at.n[1]])
    for low, tip in ((16, 42), (-27, -10)):
        for p, q in ends:
            for u in np.linspace(0, 1, 9):
                c = p + (q - p) * u
                assert not (low < c[1] < tip - 1 and abs(c @ n) < 1.5), (c, low, tip)
        peak = max((max(p[1], q[1]) for p, q in ends if min(abs(p @ n), abs(q @ n)) < .05 and tip - 1 < max(p[1], q[1]) < tip + 3), default=None)
        assert peak is not None


def test_ropes_close_together_know_their_row():
    """The page needs to know how far apart ropes hang, and which way their row runs, to leave the sky between them."""
    b = bridge()
    assert np.allclose(greats._beside(b, 400.0, 2.3)["up"], (.6, 0, .8)) and greats._beside(b, 400.0, 2.3)["size"] == 2.3
    assert not greats._beside(b, 400.0, 15.0)


def test_the_arms_on_tower_bridge_fit_their_panel():
    for _, z, parts in greats._city_arms():
        x0, y0, x1, y1 = shapely.union_all(parts).bounds
        assert .42 < z < .8 and x0 > -1.65 and x1 < 1.65 and x0 == pytest.approx(-x1, abs=.01) and 30 < y0 and y1 < 35.9


def test_the_hollows_in_a_turret_are_cut_into_it_and_point_both_ways():
    """Eight of them, a third of a metre deep and more at the widest, and the drum whole above and below."""
    M = kit.Kit({greats.BLANK: (kit.STONE, "#aaaaaa", 0)})
    greats._broached(M, (0.0, 0.0), 1.8, 0.0, 2.8, 0.0)
    P, T, N = np.array(M.P, float), np.array(M.T), np.array(M.N, float)
    r = np.hypot(P[:, 0], P[:, 2])
    assert abs(r.max() - 1.8) < 1e-3 and abs(r.min() - 1.44) < .02
    ends = (P[:, 1] < 1e-3) | (P[:, 1] > 2.8 - 1e-3)
    assert np.allclose(r[ends], 1.8, atol=1e-3)
    deepest = P[r < 1.5]
    assert len(np.unique(np.round(np.degrees(np.arctan2(deepest[:, 2], deepest[:, 0])) % 360))) == 8
    f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert (np.einsum("ij,ij->i", f, N[T].mean(1)) >= 0).all()


def test_the_golden_gates_portal_narrows_by_uneven_steps():
    """Measured on two photographs: under the lowest strut the brackets run some fifteen metres down the leg, in few steps, the lower the taller."""
    b = bridge(L=2100.0, half=13.7, **facts("golden gate"))
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    greats.deco_tower(M, b, 400.0, 152.0, 13.7, -70.0, -67.0, dict(b.more))
    P = np.array(M.P, float)
    at = greats.Place(b, 400.0)
    across, h = (P - at(0, 0, 0))[:, [0, 2]] @ at.n, P[:, 1] - at.y
    low = .213 * 152
    foot = np.unique(np.round(h[(abs(across) < 9.6) & (h > low - 16) & (h < low - .5)], 1))
    gaps = np.diff(foot[::2])
    assert low - foot.min() > 14 and len(foot) == 10
    assert gaps[0] > 3 * gaps[-1]


def test_a_pier_with_round_ends_is_lit_as_round_as_it_is():
    """Flat facets, wet and in a low sun, flashed one by one."""
    b = bridge()
    M, at = kit.Kit({BLANK: (kit.STONE, "#8b8377", .55)}), greats.Place(b, 300.0)
    ring = [(9 * np.cos(t), e * (12 + 7.6 * np.sin(t))) for e, way in ((1, np.linspace(0, np.pi, 25)), (-1, np.linspace(np.pi, 0, 25))) for t in way]
    greats._girt(M, at, [ring] * 2, [0, 5], BLANK)
    P, N, U = np.array(M.P)[:51], np.array(M.N)[:51], np.array(M.U)[:51, 0]
    assert np.allclose(P[0], P[-1]) and M.wound == [(0, 102)]
    assert (np.hypot(*(P - [at.c[0], 0, at.c[1]])[:, [0, 2]].T) > 5).all() and ((P - [at.c[0], 0, at.c[1]])[:, [0, 2]] * N[:, [0, 2]]).sum(1).min() > 0  # outwards
    assert np.allclose(np.diff(U), np.hypot(*np.diff(P[:, [0, 2]], axis=0).T))  # its courses run on
    assert (N[1:] * N[:-1]).sum(1).min() > np.cos(np.radians(14))  # and no two neighbours look far apart


def test_soot_stays_under_brooklyns_ledges():
    """Darkest where rain never comes, and drawn out in tongues below; what is black already, the joints and the cables' holes, stays as it was."""
    b, M = standing("brooklyn bridge")
    at = greats.Place(b, spans._main(b, .22, 1300)[0])
    P, light = np.array(M.P, float), np.array([sum(int(c[i:i + 2], 16) for i in (1, 3, 5)) / 3 if c[0] == "#" and len(c) == 7 else -1 for c in M.C])
    v, d = (P[:, [0, 2]] - at.c) @ at.n, (P[:, [0, 2]] - at.c) @ at.d
    mid, bay = b.more["gate"][2:]
    face = np.array([s == kit.STONE and abs(g - greats.BESIDE - .68) < 1e-6 for s, g in zip(M.S, M.G)]) & (np.abs(np.abs(d) - b.more["gate"][1] * .6) < .02) & (np.abs(np.abs(v) - mid - bay / 2) < bay / 2)
    top = P[face, 1].max()
    under, lower = light[face & (P[:, 1] < top - .8) & (P[:, 1] > top - 2)], light[face & (P[:, 1] < top - 13)]
    assert len(under) > 50 and len(lower) > 50 and under.mean() < .85 * lower.mean()
    assert M.C.count("#14120f") > 50


def test_doors_lead_out_onto_tower_bridges_piers():
    """A way through the wall as tall as a door, boards behind it, and the windows begin over its arch."""
    b, M = standing("tower bridge")
    at = greats.Place(b, 125.0)
    P = np.array(M.P, float) - [at.c[0], 70, at.c[1]]
    s, v, y = P[:, 0] * at.d[0] + P[:, 2] * at.d[1], P[:, 0] * at.n[0] + P[:, 2] * at.n[1], P[:, 1]
    wood = np.array([q == kit.WOOD for q in M.S])
    for e in (1, -1):
        leaf = wood & (np.abs(s) < 1.3) & (np.abs(v * e - 9.55) < 1) & (y < 1.4)
        assert leaf.sum() > 40 and y[leaf].max() > 1.2 and np.ptp(s[leaf]) > 2
        tri = np.array(M.T)
        mid = np.array([s[tri].mean(1), v[tri].mean(1) * e, y[tri].mean(1)]).T
        before = (np.abs(mid[:, 0]) < .8) & (mid[:, 2] > .2) & (mid[:, 2] < 1.2) & (mid[:, 1] > (v[leaf] * e).max() + .03) & (mid[:, 1] < (v[leaf] * e).max() + .5)
        assert not before.any()


def test_stays_know_how_close_they_lie():
    """They fan out from one place: close together under the cable, as far apart as their feet at the deck."""
    b, M = standing("brooklyn bridge")
    t0 = spans._main(b, .22, 1300)[0]
    stays = [q for q in M.members if q[8] == kit.ROPE and abs(q[3] - .042) < 1e-6]
    s = lambda x, z: x * .6 + z * .8
    near = [q[11] for q in stays if abs(s(q[0], q[2]) - t0) < 12]
    foot = [q[11] for q in stays if min(q[1], q[5]) < 78 and abs(s(q[0], q[2]) - t0) > 40]
    assert len(near) > 50 and len(foot) > 50 and np.median(near) < 1 and np.median(foot) > 3
    assert min(q[11] for q in stays) > .06  # (nought says that a rope hangs by itself)


def test_nothing_grows_round_tower_bridges_piers():
    """The map holds them as land, with a shore: bushes stood in the river against the stone."""
    from photocopy import surface
    from photocopy.raster import Grid
    b = bridge(L=326.0, half=9.0, piers=[125.0, 213.0], **facts("tower bridge"))
    mid = b.at(163, 0)
    grid = Grid(128, 256, *mid)
    b.outline = shapely.LineString([b.at(0, 0), b.at(326, 0)]).buffer(9)
    w = SimpleNamespace(grids=[grid], ground=[np.full((256, 256), -8.0)], data={"bridges": [b]})
    was = np.full((512, 512), surface.GRAVEL, np.uint8)
    k = bridges.bare(w, was.copy())
    at = lambda q: k[int((q[1] - mid[1] + 128) * 2), int((q[0] - mid[0] + 128) * 2)]
    for t in (125, 213):
        assert at(b.at(t, 0)) == at(b.at(t, 29)) == at(b.at(t + 13, 0)) == surface.BED
        assert at(b.at(t, 36)) == surface.GRAVEL
    b.more["water"] = -1e4  # over dry land they stay as they were
    assert (bridges.bare(w, was.copy()) != surface.BED).all()


def high_one(drop, length=150.0, span=15.0):
    s = np.linspace(0, length, 40)
    c = np.column_stack([s, np.zeros(40)])
    return bridges.Bridge(s=s, c=c, n=np.tile([0, 1.0], (40, 1)), half=np.full(40, 4.0), y=np.zeros(40), low=-drop * np.clip(np.minimum(s, length - s) / 25, .02, 1), road=(-3, 3), kind="arch", name="Viaduct", tags={}, more={"span": span})


def test_piers_too_tall_are_held_by_a_second_row_of_arches():
    def looking_down(drop):  # square metres of stone facing the ground, well below the deck: the undersides of lower arches
        M = kit.Kit(kit.skins(spans.family(b := high_one(drop), "france", FAMILIES["church"])))
        spans.arch(M, b, "france", np.random.default_rng(1))
        P, T = np.asarray(M.P), np.asarray(M.T)
        n = np.asarray(M.N)[T].mean(1)
        return ((n[:, 1] < -.7) & (P[T][:, :, 1].max(1) < -.35 * drop)).sum()
    assert looking_down(25) == 0
    assert looking_down(58) > 30


def test_rondas_bridge_stands_in_the_river_on_two_piers():
    s = np.linspace(0, 66, 34)
    b = bridges.Bridge(s=s, c=np.column_stack([s - 33, np.zeros(34)]), n=np.tile([0, 1.0], (34, 1)), half=np.full(34, 5.1), y=np.zeros(34), low=np.full(34, -84.0), road=(-3.5, 3.5), name="Puente Nuevo", tags={}, kind="arch", more={"build": "ronda", "mid": 33.0, "street": 0.0})
    M = kit.Kit(kit.skins(spans.family(b, "iberia", FAMILIES["church"])))
    greats.MAKE["ronda"](M, b, "iberia", np.random.default_rng(1))
    P, T = np.asarray(M.P), np.asarray(M.T)
    Q = P[T]
    n = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0])
    front = (np.abs(n[:, 2]) > .9 * np.linalg.norm(n, axis=1)) & (Q[:, :, 2].min(1) > 4)

    def stone(x, y):
        """Whether one of its walls stands at this place on its front."""
        a, b_, c = (Q[front][:, i, :2] for i in range(3))
        side = lambda p, q: (q[:, 0] - p[:, 0]) * (y - p[:, 1]) - (q[:, 1] - p[:, 1]) * (x - p[:, 0])
        k = np.stack([side(a, b_), side(b_, c), side(c, a)])
        return bool(((k >= 0).all(0) | (k <= 0).all(0)).any())
    for e in (1, -1):
        assert all(stone(e * 13.3, y) for y in (-5, -20, -30, -60, -81)), "a pier from the river to the road"
        assert not stone(e * 25, -8) and stone(e * 25, -2) and stone(e * 25, -20), "a side arch"
    assert not any(stone(0.3, y) for y in (-15, -40, -64, -75, -80)) and all(stone(.3, y) for y in (-3, -11.8, -67)), "two arches, one over the other"
    # what is seen from outside faces outward
    assert (np.sign(n[:, 2]) == np.sign(np.asarray(M.N)[T][:, 0, 2]))[np.abs(n[:, 2]) > .5 * np.linalg.norm(n, axis=1)].mean() > .999


def test_the_ridge_a_survey_makes_of_rondas_bridge_is_taken_out():
    from photocopy import ronda
    s = np.linspace(0, 58, 30)
    b = bridges.Bridge(s=s, c=np.column_stack([s - 29, np.zeros(30)]), n=np.tile([0, 1.0], (30, 1)), half=np.full(30, 5.1), y=np.zeros(30), low=np.zeros(30), road=(-3.5, 3.5), name="Puente Nuevo", tags={}, kind="arch", more={"build": "ronda"},
                       outline=shapely.box(-29, -5, 29, 5))
    x = np.arange(-60, 61, 1.0)
    X, Z = np.meshgrid(x, x)
    gorge = -80 * np.clip((30 - np.abs(X)) / 12, 0, 1)
    ground = np.where(np.abs(Z) < 7, np.maximum(gorge, -1.0), gorge)
    from photocopy.raster import Grid
    grid = Grid(60.5, 121)
    w = SimpleNamespace(grids=[grid], ground=[ground])
    w.height = lambda px, pz: w.ground[0][np.clip(np.round(np.asarray(pz) + 60).astype(int), 0, 120), np.clip(np.round(np.asarray(px) + 60).astype(int), 0, 120)]
    ronda.settle(w, [b])
    assert b.length > 65 and abs(b.more["mid"] - b.length / 2) < 1.5
    assert w.height(0, 0) < -75 and w.height(25, 0) < -16 and w.height(36, 0) == 0
    small = bridges.Bridge(s=s, c=np.column_stack([s - 29, np.zeros(30) + 40]), n=b.n[:30], half=np.full(30, 5.1), y=np.zeros(30), low=np.zeros(30), road=None, name="Puente Nuevo", tags={}, kind="arch", more={"build": "ronda"})
    w.ground[0] = np.full((121, 121), -4.0)
    ronda.settle(w, [small])
    assert "build" not in small.more, "another bridge of that name, over a small river"


def test_an_old_railway_viaduct_is_masonry():
    def kind(**tags):
        b = high_one(55, 290)
        b.road, b.rail, b.tags = None, True, {"bridge": "viaduct", "class": "viaduct", "bridge:structure": "arch", **tags}
        return bridges._kind(b, "france", {})
    assert kind(start_date="1863", heritage="2") == ("arch", {"span": 17})  # Morlaix
    assert kind()[0] == "arch"
    assert kind(material="steel")[0] == "ribs" and kind(start_date="1998")[0] == "ribs"


def iron_place(arch, ends, lower=None):
    """A river valley with the bridge's own ridge left in it by the survey, and the bridge as the map draws it, running from north to south."""
    from photocopy.raster import Grid
    y = np.arange(-420, 421, 1.0)
    X, Z = np.meshgrid(y, y)
    valley = -60 * np.clip((230 - np.abs(Z)) / 140, 0, 1)
    if lower:  # quays, which the lower road comes to
        valley = np.where((np.abs(Z) > 87) & (np.abs(Z) < 120), lower, valley)
    ground = np.where((np.abs(X) < 6) & (Z > 60), np.maximum(valley, 0.0), valley)
    w = SimpleNamespace(grids=[Grid(420.5, 841)], ground=[ground], frame=SimpleNamespace(xz=lambda lat, lon: (0.0, 0.0)))
    w.height = lambda px, pz: w.ground[0][np.clip(np.round(np.asarray(pz) + 420).astype(int), 0, 840), np.clip(np.round(np.asarray(px) + 420).astype(int), 0, 840)]
    z = np.linspace(-ends[1], -ends[0], 200)
    b = Bridge(s=z - z[0], c=np.column_stack([np.zeros(200), z]), n=np.tile([-1.0, 0], (200, 1)), half=np.full(200, 5.3), y=np.zeros(200), low=np.full(200, -60.0), road=(-4.8, 4.8), name="x", tags={"level": 2}, kind="ribs",
               lines=[(-4.0, 6, "pedestrian", 0, 390.0), (4.0, 6, "pedestrian", 0, 390.0), (0.0, 6, "secondary", 0, 178.0)], more={"build": "ironarch", "arch": arch}, outline=shapely.box(-5, z[0], 5, z[-1]))
    return w, b


def test_porto_s_iron_arch_carries_one_deck_and_hangs_another():
    from photocopy import ironarch
    w, b = iron_place("luis", (-181, 230), lower=-49.0)
    B = [b]
    ironarch.settle(w, B)
    top, low = B
    assert top.length > 400 and top.rail and top.road is None and low.road and abs(low.length - 186.6) < 2
    assert abs(np.median(top.y)) < 1 and abs(np.median(low.y) + 49) < 1
    assert w.height(0, 100) < -40, "the ridge is gone"
    M = kit.Kit(kit.skins(spans.family(top, "iberia", FAMILIES["church"])))
    greats.MAKE["ironarch"](M, top, "iberia", np.random.default_rng(1))
    P = np.array([(*m[:3], *m[4:7]) for m in M.members])
    x, y, z = P[:, [0, 3]], P[:, [1, 4]], P[:, [2, 5]]
    arch = (np.abs(x).max(1) > 2) & (np.abs(z).max(1) <= 86.5)
    near = lambda a, h: bool((arch & (np.abs(np.abs(z) - a).min(1) < .6) & (np.abs(y - h).min(1) < .6)).any())
    assert near(0, -8.4) and near(86, -50.5) and near(86, -34.5) and near(54, -25)  # the chords, where the photographs have them
    # nothing of it hangs into the lower road, up to the height of a bus, but where the pylons' way through is
    m = (np.abs(x) < 2.6).any(1) & (np.abs(z) < 84).all(1)
    assert not (m & (y > -48.6).any(1) & (y < -44.5).any(1) & (np.abs(x) < 2.6).all(1)).any()
    # Porto is north: its granite piers stand there, the iron tower on Gaia's side
    assert (z.max(1) > 129).any() and any(q[2] < -181 and q[1] < -8 for q in M.P)


@pytest.mark.parametrize("arch,ends", [("mariapia", (-196, 158)), ("garabit", (-290, 230))])
def test_eiffel_s_arches_stand_on_hinges(arch, ends):
    from photocopy import ironarch
    w, b = iron_place(arch, ends)
    b.lines, b.rail, b.road = [(0.0, 3, "rail", 0, 400.0)], True, None
    B = [b]
    ironarch.settle(w, B)
    assert len(B) == 1 and b.more["build"] == "ironarch"
    # the cone a survey fills in under the crown goes too, and before the water is laid
    w, q = iron_place(arch, ends)
    q.name = {"mariapia": "Ponte Maria Pia", "garabit": "Viaduc de Garabit"}[arch]
    x, z = w.grids[0].centres()
    w.ground[0] = np.maximum(w.ground[0], -5 - 1.0 * np.hypot(x, z))
    ironarch.dig(w, [q])
    assert max(w.height(0, 0), w.height(0, 25), w.height(20, 0)) < -58 and w.height(0, 160) > -45
    S = ironarch.SHAPES[arch]
    I = ironarch._Iron(S)
    assert I.lie("top", S["foot"]) == pytest.approx(I.lie("under", S["foot"])) and I.lie("top", 0) - I.lie("under", 0) == pytest.approx(10)
    M = kit.Kit(kit.skins(spans.family(b, "iberia", FAMILIES["church"])))
    greats.MAKE["ironarch"](M, b, "iberia", np.random.default_rng(1))
    assert len(M.members) > 2000 and np.isfinite(np.asarray(M.P)).all()


def test_the_great_iron_arches_are_known_by_every_spelling():
    for name, arch in (("ponte luiz i", "luis"), ("ponte luís i", "luis"), ("ponte dom luís i", "luis"), ("ponte de d. luís", "luis"), ("ponte d. maria pia", "mariapia"), ("ponte maria pia", "mariapia"), ("viaduc de garabit", "garabit")):
        b = high_one(60, 380)
        b.name, b.tags = name, {"bridge": "viaduct", "class": "viaduct", "bridge:structure": "arch"}
        kind, more = bridges._kind(b, "iberia", {})
        assert (kind, more["arch"]) == ("ribs", arch), name


def test_a_metal_deck_or_a_wide_gap_between_piers_is_no_stone_arch():
    def kind(more=None, **tags):
        b = high_one(20, 180)
        b.name, b.tags = "Pont du Test", {"bridge": "yes", "class": "bridge", "bridge:structure": "arch", **tags}
        b.more = more or {}
        return bridges._kind(b, "france", {})[0]
    assert kind() == "arch" and kind(surface="metal") == "ribs" and kind({"piers": [10.0, 170.0]}) == "ribs"


def test_a_great_house_ends_beside_a_famous_deck():
    from photocopy.buildings import _beside_decks
    deck = SimpleNamespace(outline=shapely.box(-5, -100, 5, 100), more={"build": "ironarch"})
    hotel, shed, far = shapely.box(4, 0, 64, 50), shapely.box(3, 0, 9, 6), shapely.box(20, 0, 60, 40)
    assert _beside_decks(hotel, [deck]).bounds == pytest.approx((5.8, 0, 64, 50))
    assert _beside_decks(shed, [deck]) is shed and _beside_decks(far, [deck]) is far  # (a small one is held low under it instead)


def bastei_place():
    from photocopy.raster import Grid
    x = np.arange(-120, 121, 1.0)
    X, Z = np.meshgrid(x, x)
    ground = np.where(np.abs(X) > 47, 20.0, -20.0)
    w = SimpleNamespace(grids=[Grid(120.5, 241)], ground=[ground], frame=SimpleNamespace(xz=lambda lat, lon: (0.0, 0.0)), note=lambda *a: None)
    w.height = lambda px, pz: w.ground[0][np.clip(np.round(np.asarray(pz) + 120).astype(int), 0, 240), np.clip(np.round(np.asarray(px) + 120).astype(int), 0, 240)]
    s = np.linspace(0, 95.3, 48)
    b = Bridge(s=s, c=np.column_stack([47.65 - s, np.zeros(48)]), n=np.tile([0, -1.0], (48, 1)), half=np.full(48, 1.3), y=np.full(48, 20.0), low=np.zeros(48), road=None, name="Basteibrücke", tags={"surface": "wood"}, kind="arch",
               more={"build": "bastei", "stone": "#b0a288"}, outline=shapely.box(-47, -1, 47, 1))
    return w, b


def test_the_bastei_s_seven_arches_stand_on_rocks():
    from photocopy import bastei
    w, b = bastei_place()
    bastei.settle(w, [b])
    assert b.c[0, 0] < b.c[-1, 0] and len(b.more["arches"]) == 7 and "build" not in b.more
    assert float(b.wide(41.5)) > 2.4 and float(b.wide(35)) < 1.7, "let out into its bastions"
    at = lambda s, v: float(w.height(-47.65 + s, v))
    deck = lambda s: float(b.deck(s))
    assert at(51.5, 9) > deck(51.5) + 15 and -8 < at(55.2, 0) - deck(55) < -5 and at(34, 0) < -19
    assert all(at(s, v) < deck(s) for s in np.arange(10, 94, 1) for v in (-2, 0, 2)), "one walks over the rocks"
    M = kit.Kit(kit.skins(spans.family(b, "germany", FAMILIES["church"])))
    spans.arch(M, b, "germany", np.random.default_rng(1))
    P, T = np.asarray(M.P), np.asarray(M.T)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    ok = np.linalg.norm(n, axis=1) > 1e-6
    assert ((n * np.asarray(M.N)[T[:, 0]]).sum(1)[ok] > 0).mean() > .995, "every stone faces outward"
    # a great arch is open under its crown, and a wall stands beside it
    side = np.abs(P[T][:, :, 2]).min(1) > 1.4
    low = lambda s: P[T][side & (P[T][:, :, 0].min(1) <= s - 47.65) & (P[T][:, :, 0].max(1) >= s - 47.65)][:, :, 1].min()
    assert low(34.4) > deck(34.4) - 2.2 and low(27.7) < deck(27.7) - 8


def test_rock_does_not_swell_across_a_bridge():
    from photocopy import cliffs
    w, b = bastei_place()
    b.outline = shapely.box(-47, -2, 47, 2)
    x = np.arange(-120, 121, 1.0)
    X, Z = np.meshgrid(x, x)
    w.ground = [np.where((np.abs(X) < 10) & (Z > 4) & (Z < 14), 40.0, -20.0)]  # a tower beside the middle
    w.data = {"bridges": [b]}
    near = cliffs._past_rock(w, w.ground[0])
    assert near[125, 120] and not near[120 - 40, 120] and not near[125, 160], "by the tower, and nowhere else"
    b.y = b.y + 60
    assert cliffs._past_rock(w, w.ground[0]) is None, "a deck far above the rocks is in nobody's way"


def test_a_footway_the_map_calls_asphalt_is_tar():
    w, b = bastei_place()
    b.tags = {"surface": "asphalt"}
    laid = []
    M = SimpleNamespace(face=lambda *a, **k: laid.append(a[2]))
    real, spans.lie = spans.lie, lambda *a, **k: laid.append(a[6])
    try:
        spans.floor(M, b, "germany")
        b.tags = {}
        spans.floor(M, b, "germany")
    finally:
        spans.lie = real
    assert laid == [spans.ROAD, spans.FLAGS]


def walled(material="stone"):
    """Eilean Donan's bridge as the map has it: a deck with nothing said of it, and two walls that step out round eight refuges."""
    s = np.linspace(0, 100, 51)
    b = Bridge(s=s, c=np.column_stack([s, np.zeros(51)]), n=np.tile([0, 1.0], (51, 1)), half=np.full(51, 1.6), y=np.full(51, 0.0), low=np.full(51, -5.0), road=None, name="A Castle's Bridge", tags={"bridge": "yes", "class": "bridge"})
    b.more = {"water": -5.0, "on": (s > 9)}
    line = [(0, 1.6)]
    for m in (9, 17.2, 28.5, 37.4):
        line += [(m - .75 * np.cos(a), 1.6 + .72 * np.sin(a)) for a in np.linspace(0, np.pi, 7)]
    line = np.array([*line, (100, 1.6)])
    tags = [("barrier", "wall"), ("bridge", "yes")] + ([("material", material)] if material else [])
    wall = lambda e: SimpleNamespace(geom=shapely.LineString(line * (1, e)), props={"class": "wall", "source_tags": tags})
    return SimpleNamespace(data={"near": {"infrastructure": [wall(1), wall(-1)]}}, note=lambda *a: None), b


def test_walls_of_stone_tell_a_bridge_of_stone_and_its_piers():
    from photocopy import bridges, refuges
    w, b = walled()
    refuges.tell(w, b)
    b.kind, b.more = bridges._kind(b, "britain", b.more)
    assert b.kind == "arch"
    b.y = 3 - 3 * ((b.s - 50) / 50) ** 2
    refuges.settle(w, [b])
    assert 10 < b.s[b.y.argmax()] < 37 and b.y.max() < 1.4 and abs(b.y[0]) + abs(b.y[-1]) < .01, "highest over its arches, and not over the middle of the causeway"
    A = b.more["arches"]
    assert len(A) == 3 and np.allclose([z - a for a, z in A], [6.7, 9.8, 7.4], atol=.4), "from pier to pier, and a causeway for the rest"
    assert float(b.wide(17.2)) > 2.2 and float(b.wide(23)) < 1.7 and len(b.more["on"]) == len(b.s) == len(b.y)
    M = kit.Kit(kit.skins(spans.family(b, "britain", FAMILIES["church"])))
    spans.arch(M, b, "britain", np.random.default_rng(1))
    P, T = np.asarray(M.P), np.asarray(M.T)
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    ok = np.linalg.norm(n, axis=1) > 1e-6
    assert ((n * np.asarray(M.N)[T[:, 0]]).sum(1)[ok] > 0).mean() > .995, "every stone faces outward"
    out = np.abs(P[:, 2]) > 1.8
    assert np.abs(P[out & (P[:, 1] < -1.8), 2]).max() < 2.15 < np.abs(P[out & (P[:, 1] > -.8), 2]).max(), "a bay leans out over its cutwater"


def test_walls_that_say_nothing_change_nothing():
    from photocopy import bridges, refuges
    for said in (None, "wood"):
        w, b = walled(said)
        refuges.tell(w, b)
        assert "material" not in b.tags and bridges._kind(b, "britain", dict(b.more))[0] == "beam"
    w, b = walled()
    b.rail = True
    refuges.tell(w, b)
    assert "material" not in b.tags


def test_the_ways_round_tower_bridges_towers_lie_on_their_piers():
    """They had a beam and a railing of their own two metres down inside the stone, and a first view stood on one, its eye in the flags."""
    b = bridge(L=326.0, half=9.0, piers=[125.0, 213.0], **facts("tower bridge"))
    t = np.linspace(0, np.pi, 14)
    round_, by = bridge(L=26.0, half=1.5), bridge(L=26.0, half=1.5)
    p = b.at(125.0)
    d, n = b.at(126.0) - p, b.at(125.0, 1.0) - p
    round_.s = np.linspace(0, 26, len(t))
    round_.c = np.array([p + d * 11.2 * np.cos(a) + n * (10.6 + 7 * np.sin(a)) for a in t])
    round_.n, round_.half, round_.y, round_.low = np.tile(n, (len(t), 1)), np.full(len(t), 1.5), np.full(len(t), 4.6), np.full(len(t), -3.0)
    by.c = by.c + 400 * n
    for q in (b, round_, by):
        q.outline = bridges._band(q)
    round_.road = by.road = None
    was = by.y.copy()
    bridges._on_the_piers([b, round_, by])
    top = bridges.pier_tops(b)[0][1]
    assert top < float(b.deck(125.0)) - .3 and np.allclose(round_.y, top, atol=.02), "as high as the flagstones, a step under the road"
    assert shapely.Polygon(bridges._piers(b)[0]).buffer(1.6).contains(round_.outline) and len(round_.s) == len(round_.c) == len(round_.low)
    assert (by.y == was).all() and "build" not in by.more, "any other path stays where it was"
    M = kit.Kit(kit.skins(FAMILIES["church"]))
    greats.MAKE[round_.more["build"]](M, round_, "britain", np.random.default_rng(1))
    assert not M.T and not M.members, "and nothing carries it but the pier"


def test_from_far_off_a_work_keeps_its_walls_and_loses_its_beads():
    M = kit.Kit()
    M.face([(0, 0, 0), (9, 0, 0), (9, 9, 0), (0, 9, 0)], (0, 0, 1), BLANK)
    M.face([(0, 0, 1), (.2, 0, 1), (.2, .2, 1), (0, .2, 1)], (0, 0, 1), BLANK)
    M.face([(20, 0, 0), (29, 0, 0), (29, 9, 0), (20, 9, 0)], (0, 0, 1), BLANK)
    M.bar((0, 0, 0), (8, 0, 0), .3)
    M.bar((0, 0, 0), (.4, 0, 0), .3)
    kit.lighter(M, 1)
    assert len(M.P) == len(M.S) == len(M.C) == 8 and len(M.members) == 1
    assert sorted(np.asarray(M.P)[np.asarray(M.T)][:, :, 0].max(1).tolist()) == [9, 9, 29, 29]
