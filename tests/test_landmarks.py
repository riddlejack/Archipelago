"""Landmarks known by their shape where the map has no word for them."""

from types import SimpleNamespace

import math
from dataclasses import replace
import numpy as np
import shapely

from photocopy import landmarks



def test_a_belfry_over_a_market_hall_is_no_office_tower():
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    tower, stone = shapely.box(-7, -7, 7, 7), {"height": 83.0, "facade_material": "stone"}
    hall = {"name": "Stadshallen", "class": None, "subtype": None, "height": 13.6}
    assert landmarks.clocked(hall, stone, tower, "BE") and landmarks.clocked({**hall, "name": None}, stone, tower, "BE")
    assert not landmarks.clocked({**hall, "name": None}, {"height": 83.0}, tower, "BE")
    assert not landmarks.clocked(hall, {**stone, "facade_material": "glass"}, tower, "BE") and not landmarks.clocked({**hall, "name": "The Mall"}, stone, tower, "US")
    kin, f = landmarks.look("civic tower", {**hall, **stone}, "low", 196, 7, "BE", 51.2)
    P = np.asarray(build_one(Job(tower, 0., 0., 83., 0, None, None, fa.settle(f, 7), 7, True, {**hall, **stone, "what": "civic tower", "look": kin}))[0], float)
    assert 82 < P[:, 1].max() < 86
    wide = lambda y: np.abs(P[(P[:, 1] > y) & (P[:, 1] < y + 6)][:, [0, 2]]).max()
    assert wide(70) < .75 * wide(10), "eight-sided and slender at the top"


def test_walls_round_a_palace_of_tibet_are_whitewashed():
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    line, p = np.array([(0.0, 0.0), (40.0, 0.0)]), {"height": 6.0, "battlements": False}
    raised = {}
    for white in (True, False):
        kin, f = landmarks.look("city wall", {**p, "whitewashed": white}, "china", 40, 7, "CN", 29.7)
        raised[white] = f, np.asarray(build_one(Job(shapely.LineString(line).buffer(.9, cap_style="flat"), 0., 0., 6., 0, None, None, fa.settle(f, 7), 7, True, {**p, "whitewashed": white, "line": line, "top": 6.0, "what": "city wall", "look": kin}))[0], float)
    (f, P), (g, Q) = raised[True], raised[False]
    assert f.skin == fa.STUCCO and g.skin == fa.RUBBLE
    assert P[:, 1].max() < 6.1 and (abs(P[:, 1] - 5.25) < .01).any() and not (abs(Q[:, 1] - 5.25) < .01).any(), "no teeth, but a band under its coping"


def test_the_hall_under_a_belfry_is_as_old_as_it():
    bell, hall = {"height": 83.0, "facade_color": "#F5DEB3", "facade_material": "stone"}, {"name": "Stadshallen", "height": 24.0, "roof_shape": "flat"}
    p = landmarks.beneath(hall, bell)
    assert p["castle"] and p["roof_shape"] == "hipped" and 15 < p["height"] <= 19 and p["facade_material"] == "stone"
    assert landmarks.beneath(hall, None) == {} == landmarks.beneath({**hall, "class": "townhall"}, bell)


def test_istanbuls_mosques_are_of_grey_stone_under_lead():
    for name, plaster in (("Sultanahmet Camii", False), ("Ayasofya", True)):
        assert landmarks.told(name) == "mosque", name
        kin, f = landmarks.look("mosque", {"name": name}, "levant", 4000, 7, "TR", 41.0)
        assert kin.tower == "pencil" and kin.dome == "low" and (f.skin == landmarks.fa.STUCCO) == plaster
        for c in (*f.roof, *f.accent):
            r, _, b = (int(c[k:k + 2], 16) for k in (1, 3, 5))
            assert b > r, "lead, and no orange tiles"


def test_the_tower_over_an_old_towns_gate_has_a_steep_roof():
    from photocopy import facades as fa
    from photocopy.buildings import Job, build_one
    kin, f = landmarks.look("castle tower", {"name": "Markusturm", "height": 27.0}, "germany", 54, 7, "DE", 49.4)
    q = shapely.box(-3.7, -3.7, 3.7, 3.7)
    P = np.asarray(build_one(Job(q, 0., 0., 27., 0, None, None, fa.settle(f, 7), 7, True, {"name": "Markusturm", "height": 27.0, "what": "castle tower", "look": kin}, where="germany"))[0], float)
    top = P[P[:, 1] > 26]
    assert len(top) and np.abs(top[:, [0, 2]]).max() < 1 and P[:, 1].max() < 28.5


def test_an_american_town_church_is_of_brick_or_stone_and_a_village_church_of_white_boards():
    from photocopy import facades as fa
    boards = lambda area, **p: np.mean([landmarks.look("church", {"name": "First Baptist Church", **p}, "us_east", area, seed, "US", 32.1)[1].skin == fa.CLAPBOARD for seed in range(200)])
    assert boards(800) == 0, "nobody boards a church as large as Savannah's Wesley Monumental"
    assert boards(300, town=True) < .2 and boards(300) > .5
    for seed in range(60):
        f = landmarks.look("church", {"name": ""}, "us_east", 900, seed, "US", 32.1)[1]
        r, _, b = (int(f.walls[0][k:k + 2], 16) for k in (1, 3, 5))
        assert (r > 1.6 * b) == (f.skin == fa.BRICK), "red brick, gray and buff stone"


def test_a_town_walls_far_towers_have_their_roofs_too():
    from types import SimpleNamespace
    w = SimpleNamespace(place=dict(cc="CH"), frame=SimpleNamespace(lat=47.05, lon=8.3))
    some = [(dict(name="Männliturm", height=33.0), shapely.box(0, 0, 7.5, 7.5), False), (dict(name="Turm Residenz", height=33.0, num_floors=10), shapely.box(0, 0, 9, 9), False), (dict(name="Haus", height=9.0), shapely.box(0, 0, 9, 9), False)]
    assert {i: q["what"] for i, q in landmarks._afar(w, some).items()} == {0: "castle tower"}


def test_a_nave_told_as_a_bare_box_gets_its_steep_roofs():
    """Utrecht's Dom was a block of gray stone: the map gives choir and transept as one flat box over the aisles. Their ridges meet; a round end slopes on every side; a church whose roof is told keeps it."""
    from types import SimpleNamespace as N
    import shapely
    from photocopy import churches
    choir, apse = shapely.box(10, -6, 40, 6), shapely.Polygon([(40, -6), (44, -3), (44, 3), (40, 6)])
    nave, aisles = shapely.union_all([shapely.box(-2, -24, 10, 24), choir, apse]), shapely.box(-2, -24, 48, 24)
    parts = [({"height": 20.0}, aisles), ({"height": 33.5}, nave)]
    look = N(pitch=1.3)
    out = churches._roofed(parts, look, aisles.area)
    arms = sorted(((q["roof_shape"], round(q["height"], 1)) for q, _ in out[1:]))
    assert out[0] == parts[0] and arms == [("gabled", 41.3), ("hipped", 41.3)]
    assert next(g for q, g in out[1:] if q["roof_shape"] == "hipped").bounds[0] <= 4.1, "the choir's ridge runs in to the transept's"
    assert churches._roofed(parts, N(pitch=.5), aisles.area) is parts and churches._roofed(parts[1:], look, aisles.area) == parts[1:]
    told = [parts[0], ({**parts[1][0], "roof_shape": "gabled"}, nave)]
    assert churches._roofed(told, look, aisles.area) is told


def test_slate_is_the_color_of_a_roof():
    from photocopy.buildings import _slate
    assert _slate("#778899") and _slate("#708090") and not any(map(_slate, ("blue", "#cdaa7d", "#8d8d8d", "#a8c8e8", "#2040a0", "", None)))


def test_a_minster_drawn_in_storeys_gets_its_spire():
    """A pointed church's tower told as outlines standing on each other: windows in each storey, and pierced stone at the top, not a hat of slates."""
    import shapely
    from photocopy import buildings as B, churches, landmarks as lm
    box = lambda x, h: shapely.box(x - h, -h, x + h, h)
    parts = [({"height": 34.0, "roof_shape": "gabled", "roof_height": 12.0}, shapely.box(0, -14, 80, 14)), ({"height": 40.0}, box(-8, 8.5)), ({"height": 64.0, "min_height": 40.0}, box(-8, 7)),
             ({"height": 120.0, "min_height": 64.0, "roof_shape": "pyramidal", "roof_height": 42.0}, shapely.Point(-8, 0).buffer(5.5, 4))]
    p = {"id": "x", "name": "Münster", "class": "cathedral", "parts": parts}
    whole = shapely.union_all([g for _, g in parts])
    look, fam = lm.look("church", p, "germany", 2600, 3, "DE", 48.0)
    assert look.lace and look.arch == 3
    j = B.Job(poly=whole, base=0.0, ground=0.0, height=20.0, min_height=0.0, floors=None, shape=None, family=fam, seed=3, near=True, tags=p | {"look": look, "cc": "DE"})
    M = B.Mesh()
    top, *_ = churches.raise_church(j, M, look, np.random.default_rng(3))
    y = np.array(M.P)[:, 1]
    assert abs(top - 120) < 1 and y.max() < 126
    for lo, hi in ((10, 38), (42, 62), (66, 76), (80, 118)):
        assert ((y > lo) & (y < hi)).sum() > 200, f"nothing between {lo} and {hi} m"


def test_a_tower_told_twice_stands_once():
    top = shapely.Point(0, 0).buffer(6)
    church = {"height": 22.0, "parts": [({"height": 161.5, "min_height": 70.0}, top)]}
    assert landmarks._tallest(church) == 161.5 and landmarks._tallest({"height": None}) == 0


def test_a_low_shed_beside_a_part_nobody_measured():
    from types import SimpleNamespace as NS

    from photocopy import masses
    whole = shapely.box(0, 0, 40, 20)
    parts = [({"height": 6.0}, shapely.box(0, 0, 3, 3)), ({}, whole), ({"height": None}, shapely.box(0, 0, 30, 20))]
    j = NS(poly=whole, height=9.0, base=0.0, ground=0.0, tags={}, near=True, seed=1, family=None, where="germany")
    assert masses.from_parts(j, parts, 9.0)


def test_one_landmark_that_fails_costs_no_world(monkeypatch, capsys):
    import pytest

    from photocopy import buildings as B, facades
    monkeypatch.setattr(landmarks, "build", lambda *a: 1 / 0)
    j = B.Job(poly=shapely.box(0, 0, 12, 9), base=0.0, ground=0.0, height=9.0, min_height=0.0, floors=None, shape=None, family=facades.FAMILIES["church"], seed=3, near=True, where="germany", tags={"id": "x", "look": landmarks.Look("church")})
    monkeypatch.delenv("PYTEST_CURRENT_TEST", raising=False)
    assert B.build_one(j) is not None and "ZeroDivisionError" in capsys.readouterr().out
    monkeypatch.setenv("PYTEST_CURRENT_TEST", "here")
    with pytest.raises(ZeroDivisionError):
        B.build_one(j)


def test_a_pointed_church_has_a_great_window_over_its_door():
    """From the outline alone and from a mapper's parts; and two turrets on its corners do not close the front."""
    from types import SimpleNamespace
    from photocopy import buildings as B, churches
    whole = shapely.box(-24, -9, 24, 9)
    parts = [({"height": 24.0, "roof_height": 7.0, "roof_shape": "gabled"}, shapely.box(-24, -5, 24, 5)), ({"height": 26.0}, shapely.box(-24.5, -6.5, -22.5, -4)), ({"height": 26.0}, shapely.box(-24.5, 4, -22.5, 6.5))]
    for p in ({}, {"parts": parts}):
        look, fam = landmarks.look("church", p, "britain", whole.area, 5, "GB", 52.6)
        look.arch, look.buttress, look.tower = 3, True, "beside"
        M, spec = B.Mesh(), SimpleNamespace(poly=whole, family=fam, base=0.0, ground=0.0, height=16.0, laser=None, tags=p, near=True, edges=None)
        churches.raise_church(spec, M, look, np.random.default_rng(3))
        T, K = np.asarray(M.P)[np.asarray(M.T)], np.asarray([k if np.isscalar(k) else k[0] for k in M.K])[np.asarray(M.T)[:, 0]]
        west = (T[:, :, 0].max(1) < -22) & (np.ptp(T[:, :, 0], axis=1) < .1) & (np.abs(T[:, :, 2]).max(1) < 5)
        area = lambda kind: np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1)[west & (K == kind)].sum() / 2
        assert area(B.GLASS) > 9 and area(B.TIMBER) > 2, "glass and oak in the west wall"


def test_a_long_wall_keeps_its_windows_beside_a_transept():
    """Leiden's Pieterskerk: fifty metres of aisle stood without a window, because a transept rises before a part of them. Every bay has one broad window now."""
    from types import SimpleNamespace
    from photocopy import buildings as B, churches
    parts = [({"height": 24.0, "roof_height": 7.0, "roof_shape": "gabled"}, shapely.box(-30, -8, 30, 8)), ({"height": 24.0, "roof_height": 7.0, "roof_shape": "gabled", "roof_direction": 0}, shapely.box(4, -16, 16, 16))]
    whole = shapely.union_all([g for _, g in parts])
    look, fam = landmarks.look("church", {"parts": parts}, "low", whole.area, 5, "NL", 52.1)
    look.arch, look.buttress, look.tower = 3, True, None
    M, spec = B.Mesh(), SimpleNamespace(poly=whole, family=fam, base=0.0, ground=0.0, height=24.0, laser=None, tags={"parts": parts}, near=True, edges=None)
    churches.raise_church(spec, M, look, np.random.default_rng(3))
    T, K = np.asarray(M.P)[np.asarray(M.T)], np.asarray([k if np.isscalar(k) else k[0] for k in M.K])[np.asarray(M.T)[:, 0]]
    south = (np.ptp(T[:, :, 2], axis=1) < .1) & (np.abs(T[:, :, 2].mean(1) - 8) < 1) & (T[:, :, 0].max(1) < 4) & (K == B.GLASS)
    glass = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1)[south].sum() / 2
    assert glass > .2 * 34 * 17, f"{glass:.0f} square metres of glass in the wall left of the transept"


def test_no_colored_dome_without_a_record():
    """A judge took Cusco's churches for Greek ones: white towers under blue and golden domes, which no map had told of."""
    def warm(c):
        r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
        return r >= g >= b
    for lat, lon, cc, where in ((-13.52, -71.97, "PE", "latin"), (20.91, -100.74, "MX", "latin"), (37.88, -4.78, "ES", "iberia")):
        for seed in range(12):
            l, f = landmarks.look("church", {"name": "San Blas"}, where, 900, seed, cc, lat, lon)
            assert all(warm(c) for c in f.accent) or cc == "ES", (cc, f.accent)
            assert "#4f7f8f" not in f.accent and "#c79a4a" not in f.accent
    assert landmarks.look("church", {"name": "San Blas"}, "latin", 900, 1, "MX", 19.04, -98.2)[1].accent == ("#c79a4a", "#4f7f8f")  # Puebla's tiles


def test_a_spire_drawn_from_the_ground_stands_on_its_tower():
    """New Orleans: the mapper drew the middle spire from the ground up inside its own tower, and two walls a hand apart cut one clock in half."""
    from photocopy import masses
    tower, spire = shapely.box(0, 0, 7, 7), shapely.box(.6, .6, 6.4, 6.4)
    parts = [({"height": 31.0, "roof_shape": "pyramidal", "roof_height": 1.0}, tower), ({"height": 31.0, "roof_shape": "pyramidal", "roof_height": 48.0}, spire)]
    q = [masses._standing(t, p, parts) for t, p in parts]
    assert q[0] is parts[0][0] and q[1]["min_height"] == 30.0


def test_a_brick_church_does_not_take_its_color_from_copper_aisles():
    """Lübeck's St. Mary's stood green from foot to tip: only the walls between two copper roofs had a color on the map."""
    from photocopy.buildings import _apart
    from types import SimpleNamespace as N
    body, aisle = shapely.box(0, 0, 80, 16), shapely.box(0, 16, 60, 26)
    p = {"name": "St.-Marien-Kirche", "parts": [({"height": 40.0, "facade_material": "brick"}, body), ({"height": 30.0, "min_height": 20.0, "facade_material": "metal", "facade_color": "#33CC99"}, aisle)]}
    q = _apart(N(data={"scans": [None]}), [(p, shapely.union_all([body, aisle]), True)], {0: {"what": "church"}})[0][0]
    assert q["facade_material"] == "brick" and not q.get("facade_color")


def test_a_church_on_a_slope_has_its_door_where_one_walks_in():
    """Cusco's cathedral stood on ground four metres below its floor: the doors hung over a blank wall."""
    whole = shapely.box(-15, -30, 15, 30)
    look, fam = landmarks.look("church", {}, "latin", whole.area, 3, "PE", -13.5)
    from photocopy import masses as ms
    from photocopy import buildings as B, churches
    lows = []
    for fall in (0.0, 4.0):
        j = SimpleNamespace(poly=whole, family=fam, base=-fall, ground=0.0, height=16.0, laser=None, tags={"faces": (0.0, 1.0)}, near=True, edges=None)
        P, d, L = ms.outline_edges(j)
        at = lambda p: -fall * (p[1] + 30) / 60 * 1.0
        j.edges = np.array([[0, -1e9, at(p), at(p + e * l), 9] for p, e, l in zip(P, d, L)])
        M = B.Mesh()
        churches.raise_church(j, M, look, np.random.default_rng(3))
        lows.append(churches._level(j, (P, d, L), np.array([0.0, 1.0])))
    assert lows[0] == 0.0 and -4.1 < lows[1] < -3.5


def test_no_temple_front_on_an_old_town_hall():
    of = lambda p, where: landmarks.look("palace", p, where, 1600.0, 3, "DE", 49.4)[0].portico
    assert not of({"class": "townhall", "name": "Neues Rathaus"}, "germany") and of({"class": "museum", "name": "Altes Museum"}, "germany") and of({"class": "townhall"}, "usa")


def test_pinnacles_make_no_palace_and_a_concrete_hall_no_temple():
    """Lübeck's Holstentor was a palace for the pinnacles on its roof; Norwich's city hall of 1938 had Corinthian columns."""
    from photocopy import facades as fa
    small = [({"height": 28.0, "min_height": 24.5}, shapely.box(x, 0, x + .5, .5)) for x in range(8)]
    gate = ({"name": "Holstentor", "class": "civic", "subtype": "civic", "height": 38.0, "parts": small}, shapely.box(0, 0, 12, 30), True)
    hall = ({"name": "City Hall", "class": "government", "subtype": "civic", "height": 30.0, "facade_material": "cement_block"}, shapely.box(60, 0, 100, 70), True)
    w = SimpleNamespace(place={"cc": "DE"}, frame=SimpleNamespace(lat=53.9, lon=10.7), data={"near": {}, "far": {}})
    assert not any(q["what"] == "palace" for q in landmarks.know(w, [gate, hall]).values())
    assert fa.choose(hall[0], 30.0, 2800, "britain", np.random.default_rng(1), .5).wall != fa.CLASSICAL


def test_a_tall_tower_of_castile_ends_in_a_dome():
    from photocopy import churches
    parts = [({"height": 88.0}, shapely.box(0, 0, 16.5, 17)), ({"height": 30.0}, shapely.box(16.5, 0, 90, 50))]
    got = churches._domed(parts, "iberia")
    assert len(got) == 3 and churches._domed(parts, "france") == parts
    shaft, dome = got[0], got[1]
    assert shaft[0]["height"] == dome[0]["min_height"] and 45 < shaft[0]["height"] < 60
    assert dome[0]["roof_shape"] == "dome" and dome[0]["height"] < 88 and len(dome[1].exterior.coords) == 9 and dome[1].area < shaft[1].area
    low = [({"height": 43.0}, shapely.box(0, 0, 16, 17))]
    assert churches._domed(low, "iberia") == low, "Avila's is a fortress, and flat"


def test_a_great_front_of_piers_gets_portals_and_a_rose():
    """Strasbourg: on the map its west front is a block with four piers and nothing between them."""
    from types import SimpleNamespace as N
    from photocopy import buildings as B, roofs, westfront
    from photocopy.masses import Mass
    box = lambda *b, h=50.0: Mass(shapely.box(*b), 0.0, h, [(0.0, 0.0, h)], roofs.FLAT)
    piers = [box(-6, z - 1.5, 0, z + 1.5) for z in (-19, -7, 7, 19)]
    wall = box(-30, -20, -5, 20)
    j = N(ground=0.0, base=0.0, where="france", near=True)
    for A, want in (([wall, *piers], True), ([wall], False), ([box(-30, -20, -5, 20, h=20.0), *piers], False)):
        M = B.Mesh()
        assert westfront.bays(j, M, A, np.array([1.0, 0.0]), N(rose=True, known={})) is want
        if want:
            P, K = np.asarray(M.P, float), np.asarray(M.K).reshape(len(M.P), -1)[:, 0]
            glass, wood = P[K == B.GLASS], P[K == B.TIMBER]
            assert len(M.veiled) == 9 or len(M.veiled) >= 3
            assert np.abs(glass[:, 2]).min() < 3 and glass[:, 1].max() > 38 and {round(z / 13) for z in wood[:, 2]} == {-1, 0, 1}
            assert P[:, 0].max() < 1.5 and P[:, 0].min() > -7  # nothing far before the piers or behind the wall
        else:
            assert not len(M.P)


def test_a_famous_front_has_its_own_count_of_doors():
    """Orleans: five bare doors, three roses, and over them two towers that no map has."""
    from types import SimpleNamespace as N
    from photocopy import buildings as B, roofs, westfront
    from photocopy.masses import Mass
    known = landmarks.counted(47.9017, 1.9103)
    assert known["doors"] == (2, 1, 2) and not landmarks.counted(47.9, 1.95) and not landmarks.counted(47.9017, None)
    box = lambda *b, h=50.0: Mass(shapely.box(*b), 0.0, h, [(0.0, 0.0, h)], roofs.FLAT)
    A = [box(-30, -20, -5, 20), *(box(-6, z - 1.5, 0, z + 1.5) for z in (-19, -7, 7, 19))]
    M = B.Mesh()
    assert westfront.bays(N(ground=0.0, base=0.0, where="france", near=True), M, A, np.array([1.0, 0.0]), N(rose=True, known=known))
    P, K = np.asarray(M.P, float), np.asarray(M.K).reshape(len(M.P), -1)[:, 0]
    z = np.sort(np.unique(P[K == B.TIMBER][:, 2].round(1)))
    assert 1 + (np.diff(z) > 1.2).sum() >= 5 and 78 < P[:, 1].max() < 86
    assert np.abs(P[P[:, 1] > 60][:, 2]).min() > 4, "and the sky between its towers"


def test_pinnacles_higher_than_the_top_of_a_tower_are_a_crown_without_a_spire():
    """Ghent's St. Bavo: three outlines within each other and four spikes that stand higher than all of them. It had got a pointed hat."""
    from types import SimpleNamespace as N
    from photocopy import churches
    sq = lambda r, x=0.0, z=0.0: shapely.box(x - r, z - r, x + r, z + r)
    pile = [({"height": 60.0}, sq(6.8)), ({"height": 78.0}, sq(5.1)), ({"height": 83.0, "roof_shape": "flat"}, sq(3.3))]
    spikes = [({"height": 89.0, "roof_shape": "pyramidal"}, sq(1, x, z)) for x in (-6, 6) for z in (-6, 6)]
    hat = lambda parts: [q for q, _ in churches._piled(parts, N(arch=3)) if q.get("stage") and q.get("roof_shape") == "pyramidal"]
    assert hat(pile) and not hat(pile + spikes)


def test_orleans_keeps_its_front_from_the_map_to_the_doors():
    """All the way from the outline the map has: a rule made for Bayeux had smoothed away the piers that tell its bays, and the front was a bare wall without towers."""
    import json
    from pathlib import Path
    from types import SimpleNamespace as N
    from photocopy import buildings as B
    d = json.loads((Path(__file__).parent / "orleans.json").read_text())
    whole = shapely.Polygon(d["outline"])
    p = {"height": 40.0, "class": "cathedral", "subtype": "religious", "names": {"primary": "Cathédrale Sainte-Croix"}}
    p["parts"] = [(dict(height=h, roof_shape=r, roof_height=up), shapely.Polygon(g)) for h, r, up, g in d["parts"]]
    look, family = landmarks.look("church", p, "france", whole.area, 5, "FR", 47.9018, 1.9103)
    x, z = (q.ravel() for q in np.meshgrid(np.arange(-68.0, 62), np.arange(-40.0, 40)))
    on = shapely.contains_xy(whole, x, z)
    nave = shapely.contains_xy(shapely.Polygon(d["parts"][0][3]), x, z)
    laser = (x[on], z[on], np.where(nave, 44.0, 18.0)[on], 1.0)
    for seen in (None, laser):  # and as well where a laser has measured the town: from its points alone the front was a bare wall again
        M = B.Mesh()
        landmarks.build(B.Job(poly=whole, base=0.0, ground=0.0, height=36.0 if seen else 40.0, min_height=0.0, floors=None, shape=None, family=family, seed=5, near=True, where="france", tags=p | {"look": look, "cc": "FR"}, laser=seen), M, np.random.default_rng(5))
        P, K = np.asarray(M.P, float), np.asarray(M.K).reshape(len(M.P), -1)[:, 0]
        at = np.sort(np.unique(P[(K == B.TIMBER) & (P[:, 0] < -40)][:, 2].round(1)))
        assert 78 < P[:, 1].max() < 86 and 1 + (np.diff(at) > 1.2).sum() >= 5, "two towers, five doors"
        assert np.ptp(P[P[:, 1] > 60][:, 2]) > 20


def test_a_dome_of_unknown_height_stands_over_the_roof():
    """Sant'Agnese on Piazza Navona: the map draws its dome and says no height at all; it had sunk into the roof."""
    from types import SimpleNamespace as N
    from photocopy import masses
    whole = shapely.box(-22, -22, 22, 22)
    j = N(poly=whole, ground=0.0, base=0.0, tags={}, where="italy", family=None, near=True, laser=None)
    parts = [({"roof_shape": "dome"}, shapely.Point(0, 0).buffer(13.7))]
    dome = max(masses.from_parts(j, parts, 20.0), key=lambda m: m.peak)
    assert dome.role == "drum" and 40 < dome.peak < 50 and dome.eave > 25
    j.tags = {"height": 40.0}
    assert max(m.peak for m in masses.from_parts(j, parts, 40.0)) < 41, "unless the height of the whole is told"


def test_only_the_chief_church_of_a_roman_quarter_gets_a_tower_nobody_told_of():
    look = lambda **p: landmarks.look("church", p, "italy", 900, 4, "IT", 41.8885, 12.4847)[0]
    chief, lesser = look(), look(lesser=True)
    assert chief.tower and chief.stem <= 1.2 and (chief.tiled or chief.cap != "pyramid")
    assert not lesser.tower and not lesser.dome


def test_a_church_is_not_as_high_as_its_towers():
    """Bayeux: the map gives the whole the height of a tower, the towers and the nave theirs, and nothing to what is between. All of that had stood 65 m high."""
    from types import SimpleNamespace as N
    from photocopy import masses, roofs
    whole = shapely.box(-50, -24, 46, 24)
    parts = [({"height": 60.0, "roof_shape": "hipped", "roof_height": 30.0}, shapely.box(-50, z - 4, -42, z + 4)) for z in (-12, 12)]
    parts += [({"height": 20.0, "roof_shape": "gabled"}, shapely.box(-42, -11, 46, 11))]
    j = N(poly=whole, ground=0.0, base=0.0, tags={"height": 76.5}, where="france", family=None, near=True)
    A = masses.from_parts(j, parts, 76.5)
    assert max(m.peak for m in A if m.role != "tower") < 21
    assert sum(m.role == "tower" for m in A) == 2 and all(m.kind != roofs.HIP or m.cap or m.rise > 25 for m in A if m.role == "tower")


def test_a_hall_on_open_arches_lets_one_walk_through():
    """Bergamo's Palazzo della Ragione: the map hangs a hall of five metres' height over a dozen piers, and it had got a blank wall all round."""
    from photocopy import buildings as B, classical
    whole = shapely.box(-18, -11, 18, 11)
    parts = [({"height": 12.0, "min_height": 5.0, "roof_shape": "gabled"}, whole)]
    parts += [({"height": 5.0}, shapely.box(x - 1, z - 1, x + 1, z + 1)) for x in (-17, -6, 6, 17) for z in (-10, 0, 10)]
    look, fam = landmarks.look("palace", {"parts": parts}, "italy", whole.area, 5, "IT", 45.7)
    M, j = B.Mesh(), SimpleNamespace(poly=whole, family=fam, base=0.0, ground=0.0, height=12.0, laser=None, tags={"parts": parts}, near=True, edges=None, where="italy", seed=3)
    got = classical.raise_palace(j, M, look, np.random.default_rng(3))
    assert len(got) == 3 and 8 < got[0] < 13, "what the builder wants to be told of a landmark"
    T, K = np.asarray(M.P)[np.asarray(M.T)], np.asarray([k if np.isscalar(k) else k[0] for k in M.K])[np.asarray(M.T)[:, 0]]
    front = [shapely.Polygon(t[:, :2]) for t in T if abs(t[:, 2] - 11).max() < .02]  # the long side, looked at straight on
    wall = shapely.union_all([g for g in front if g.area > 1e-4])
    assert not any(wall.contains(shapely.Point(x, 1.7)) for x in (-11.5, 0, 11.5)) and all(wall.contains(shapely.Point(x, 1.7)) for x in (-6, 6))
    assert wall.contains(shapely.Point(3.0, 5.3)) and (K == B.GLASS).any()


def test_aisles_of_one_floor_are_one_tall_room():
    from photocopy.churches import _aisles
    nave, all_, chapel, cloister = shapely.box(0, 0, 90, 22), shapely.box(-10, -20, 130, 40), shapely.box(100, 0, 110, 9), shapely.box(0, 40, 40, 90)
    out = _aisles([({"height": 37.0, "num_floors": 1}, nave), ({"num_floors": 1}, all_), ({"num_floors": 1}, chapel), ({"num_floors": 3}, cloister)], 12000)
    assert [q.get("height") for q, _ in out] == [37.0, 18.5, 11.1, None]
    assert _aisles([({"num_floors": 1}, chapel)], 300) == [({"num_floors": 1}, chapel)]


def test_a_front_that_goes_into_its_doors_is_one_wall():
    from photocopy.churches import _planed
    west = [(0, 0), (3, 3), (3, 5), (0, 8), (0, 13), (3.5, 17), (3.5, 21), (0, 25), (0, 30)]
    T = shapely.Polygon([*west, (70, 30), (80, 22), (84, 15), (80, 8), (70, 0)])
    out = _planed(T)
    assert out.contains(shapely.box(.1, 1, 3, 29)) and out.intersection(shapely.box(60, -5, 90, 40)).equals(T.intersection(shapely.box(60, -5, 90, 40)))


def test_a_great_dome_on_a_drum_means_columns_not_buttresses():
    """St Paul's, the Invalides and the Pantheon had stood in pointed windows, and where a laser had measured the town the dome was gone too."""
    import shapely
    from photocopy import landmarks
    drum = {"height": 72.0, "min_height": 48.0, "roof_shape": "dome", "roof_height": 17.0}
    p = {"name": "Eglise du Dome", "class": "church", "parts": [(drum, shapely.Point(0, 0).buffer(14)), ({"height": 36.0}, shapely.box(-20, -20, 20, 20))]}
    for cc, where in (("FR", "france"), ("GB", "britain"), ("DE", "germany")):
        l, _ = landmarks.look("church", p, where, 3000, 5, cc, 48.85, 2.31)
        assert l.grand and l.order and l.arch != 3 and not l.buttress
        assert not landmarks.look("church", {**p, "parts": p["parts"][1:]}, where, 3000, 5, cc, 48.85, 2.31)[0].grand


def test_a_neighborhoods_flat_mosque_gets_no_great_dome():
    over = lambda area, **p: landmarks.look("mosque", p, "levant", area, 7, "IL", 32.05)[0].dome
    assert over(500, roof_shape="flat") == "" and over(180) == "low" and over(1200) == "dome"


def test_an_angel_has_wings_and_is_of_marble():
    from photocopy import towers
    who = lambda n, **k: towers.of_whom({"name": n, **k})
    assert {who(n) for n in ("Angelo con la croce", "Statua dell'Angelo", "Friedensengel", "Archangel Michael", "Vittoria Alata")} == {"a"}
    assert who("Friedrich Engels") == who("Los Angeles pioneers") == who("Angelo Brofferio") == "m" and who("San Pietro") == "robed"


def test_lvivs_churches_are_baroque_and_kyivs_wear_onions():
    def look(lat, lon):
        return landmarks._church("Церква Успіння", {}, "east_europe", 600, np.random.default_rng(3), lambda *a: a[0], landmarks.fa.FAMILIES["civic"], "UA", lat, lon)[0]
    assert look(49.84, 24.03).cap == "baroque" != look(50.45, 30.52).cap


def test_a_town_hall_that_only_its_name_gives_away():
    from types import SimpleNamespace

    from photocopy import landmarks
    at = lambda x, s: shapely.box(x, 0, x + s, s)
    raw = lambda: [({"name": "Stadhuis Brugge", "subtype": "entertainment"}, at(0, 36), True), ({"class": "church", "name": "Basiliek"}, at(60, 25), True), ({"name": "Stadhuisbrouwerij"}, at(200, 20), True),
                   ({"name": "Stadhuis", "class": "office"}, at(300, 40), True)]
    r = raw()
    assert landmarks.town_halls(SimpleNamespace(place={"cc": "BE"}), r) == 1
    hall = r[0][0]
    assert hall["class"] == "townhall" and hall["castle"] and hall["facade_material"] == "stone" and 15 < hall["height"] < 20 and r[2][0] == raw()[2][0]
    r = raw()
    landmarks.town_halls(SimpleNamespace(place={"cc": "FR"}), r)
    assert r[0][0]["class"] == "townhall" and "castle" not in r[0][0]


def test_a_small_palace_in_the_river_is_a_stronghold():
    from types import SimpleNamespace

    from photocopy import landmarks
    from photocopy.raster import Grid
    g = Grid(64, 128)
    X, Z = g.centres()
    w = SimpleNamespace(place={"cc": "FR"}, grids=[g], data={"wet": {0: np.abs(Z) < 20}})
    raw = [({"name": "Palais de l'Isle"}, shapely.box(-15, -8, 15, 8), True), ({"name": "Palais de Justice"}, shapely.box(-15, 30, 15, 50), True)]
    assert landmarks.in_the_stream(w, raw) == 1 and raw[0][0]["castle"] and "castle" not in raw[1][0]


def test_a_dome_drawn_as_blocks_one_in_another_is_a_dome_again():
    from photocopy import masses as ms, landmarks
    at = lambda a, h, s=None: ({"height": h, **({"roof_shape": s} if s else {})}, shapely.Point(0, 0).buffer((a / math.pi) ** .5))
    hall = ({"height": 30}, shapely.box(-80, -30, 80, 30))
    havana = [hall, at(568, 70), at(.4, 92), at(872, 65), at(40, 90, "dome"), at(80, 85), at(491, 75, "dome"), at(207, 80, "dome"), at(970, 60)]
    got = ms.ringed(havana)
    dome = max((t for t in got if t[0].get("roof_shape") == "dome"), key=lambda t: t[1].area)
    assert 78 < dome[0]["height"] < 85 and 30 < dome[0]["min_height"] < 60 and len(got) < 7
    lamp = min((t for t in got if t[0].get("roof_shape") == "dome"), key=lambda t: t[1].area)
    assert lamp[0]["height"] == 90 and 75 < lamp[0]["min_height"] < dome[0]["height"]
    assert any(q["height"] == dome[0]["min_height"] for q, _ in got)  # and its drum stands on something
    assert landmarks._on_a_drum({"parts": havana}, 10000)
    steps = [hall, at(900, 60), at(700, 90), at(500, 120), at(300, 150), at(100, 180)]  # a tower that steps back stays one
    assert ms.ringed(steps) == steps and not landmarks._on_a_drum({"parts": steps}, 10000)


def test_a_town_hall_takes_the_name_of_the_pin_inside_it():
    from types import SimpleNamespace

    from photocopy import landmarks
    from photocopy.sources.overture import Feature
    named = lambda n: {"names": {"primary": n}}
    hall, other, held = Feature(shapely.box(0, 0, 30, 25), {"class": "civic"}), Feature(shapely.box(50, 0, 80, 25), {"class": "civic"}), Feature(shapely.box(100, 0, 130, 25), {"class": "civic", **named("Waag")})
    pins = [Feature(shapely.Point(10, 10), named("Stadhuis Delft") | {"basic_category": "government_office"}), Feature(shapely.Point(60, 10), named("Stadhuis Café") | {"basic_category": "cafe"}),
            Feature(shapely.Point(110, 10), named("Stadhuis Delft"))]
    w = SimpleNamespace(data={"near": {"building": [hall, other, held], "place": pins}})
    assert landmarks.signed_halls(w) == 1 and landmarks.signed_halls(w) == 0
    assert hall.name == "Stadhuis Delft" and hall.props["class"] == "townhall" and other.name is None and held.name == "Waag"


def test_an_old_town_s_civic_house_under_a_belfry_is_its_town_hall():
    from types import SimpleNamespace

    from photocopy import landmarks
    from photocopy.sources.overture import Feature
    make = lambda: Feature(shapely.box(0, 0, 45, 32), {"id": "h", "class": "civic", "subtype": "civic"})
    spire = Feature(shapely.box(20, 0, 26, 6), {"building_id": "h", "height": 56.0, "min_height": 37.0, "roof_shape": "pyramidal"})
    hall = make()
    assert landmarks.signed_halls(SimpleNamespace(place={"cc": "BE"}, data={"near": {"building": [hall], "building_part": [spire]}})) == 1 and hall.props["class"] == "townhall" and hall.name
    young = make()
    assert landmarks.signed_halls(SimpleNamespace(place={"cc": "US"}, data={"near": {"building": [young], "building_part": [spire]}})) == 0 and young.name is None
    shaft, body, top = ({"height": 37.0}, shapely.box(18, 0, 27, 9)), ({"id": "b"}, shapely.box(0, 0, 45, 32)), (spire.props, spire.geom)
    raw = [({**hall.props, "parts": [shaft, body, top]}, hall.geom, True)]
    assert landmarks.town_halls(SimpleNamespace(place={"cc": "BE"}), raw) == 1
    said = raw[0][0]
    assert all(q["facade_material"] == "stone" for q, _ in said["parts"]) and [bool(q.get("castle")) for q, _ in said["parts"]] == [True, True, True]
    assert said["parts"][1][0]["cloth"]
    assert said["parts"][0][0]["borne"] and not landmarks.clocked(hall.props, *said["parts"][0], "BE") and said["parts"][1][0]["roof_shape"] == "hipped" and landmarks.beneath(said, None)["roof_shape"] == "hipped"
    raw = [({**hall.props, "parts": [shaft, body]}, hall.geom, True)]
    assert landmarks.town_halls(SimpleNamespace(place={"cc": "BE"}), raw) == 0


def _great_tower(cc="NL"):
    """A brick shaft with two eight-sided storeys and a spire on it, beside a nave: Delft's, in rough."""
    from photocopy import buildings, facades as fa
    ring = lambda r: shapely.Polygon([(r * math.cos((k + .5) * math.pi / 4), r * math.sin((k + .5) * math.pi / 4)) for k in range(8)])
    brick = {"facade_material": "brick"}
    parts = [({"height": 37.0, **brick}, shapely.box(-7, -7, 7, 7)), ({"height": 57.0, "min_height": 37.0}, ring(6.4)),
             ({"height": 108.0, "min_height": 57.0, "roof_shape": "pyramidal", "roof_height": 35.0}, ring(5.6)), ({"height": 30.0, "roof_shape": "gabled", "roof_height": 9.0, **brick}, shapely.box(7, -13, 70, 13))]
    poly = shapely.union_all([g for _, g in parts])
    p = {"name": "Nieuwe Kerk", "what": "church", "height": 108.0, "parts": parts, **brick}
    kin, f = landmarks.look("church", p, "low", poly.area, 7, cc, 52.0, 4.4)
    kin = replace(kin, spot=())  # (three storeys or more are built by storied.py, which test_storied.py looks at: this is what goes for towers of fewer)
    return buildings.Job(poly, 0., 0., 108., 0, None, None, fa.settle(f, 7), 7, True, {**p, "look": kin}, where="low")


def test_the_highest_storey_with_room_tells_the_time_and_the_spire_stands_in():
    from photocopy import buildings, ornament as o
    m = buildings.assemble([_great_tower()], ["a"])
    P, K = m["position"], m["kind"]
    gilt = P[(K == o.GILT) & (P[:, 1] < 100)]
    assert len(gilt) and .60 < gilt[:, 1].min() / 108 and gilt[:, 1].max() / 108 < .70, "one black dial with gilt hours, under the spire"
    spire = P[(K == o.SHEET) | (K == o.PITCHED) & (np.hypot(P[:, 0], P[:, 2]) < 6)]
    foot = spire[(spire[:, 1] > 72.5) & (spire[:, 1] < 73.5)]
    assert np.hypot(foot[:, 0], foot[:, 2]).max() < .8 * 5.6
    f = _great_tower().family
    assert all(c[0] == "#" and int(c[1:3], 16) < int(c[3:5], 16) + 12 for c in f.accent), "slate and lead, no copper"


def test_a_town_halls_gothic_tower_is_built_storey_over_storey():
    """Brussels': a bare shaft with slits stood on the hall, for the hall's own plain walls went up to its tip."""
    from photocopy import buildings, facades as fa, ornament as o
    ring = lambda r, x=0., z=0.: shapely.Polygon([(x + r * math.cos((k + .5) * math.pi / 4), z + r * math.sin((k + .5) * math.pi / 4)) for k in range(8)])
    shaft, spire, hall = shapely.box(-4.5, -4.5, 4.5, 4.5), ring(3.3), shapely.box(-30, 0, 30, 24)
    parts = [({"height": 37.0, "num_floors": 7}, shaft), ({"height": 92.0, "min_height": 37.0, "roof_shape": "pyramidal", "roof_height": 20.0}, spire),
             *[({"height": 52.0, "min_height": 37.0, "roof_shape": "pyramidal", "roof_height": 3.0}, ring(1.1, x, z)) for x in (-4, 4) for z in (-4, 4)], ({"num_floors": 3}, hall.difference(shaft))]
    w = SimpleNamespace(place={"cc": "BE"}, frame=SimpleNamespace(lat=50.85, lon=4.35), data={"near": {}})
    raw = [({"id": "h", "class": "townhall", "subtype": "civic", "name": "Town hall", "parts": parts}, hall.union(shaft), True, 9)]
    assert landmarks.town_halls(w, raw) == 1 and len(raw) == 2
    (p, g, *_), (q, foot, *_) = raw
    assert p["castle"] and p["cloth"] and len(p["parts"]) == 1 and landmarks.spired(p), "the hall keeps what is left"
    assert q["flaming"] and q["height"] == 92 and len(q["parts"]) == 6 and abs(foot.area - 81) < 2
    kin, f = landmarks.look("bell tower", q, "low", foot.area, 7, "BE", 50.85, 4.35)
    j = buildings.Job(foot, 0., 0., 92., 0, None, None, fa.settle(f, 7), 7, True, {**q, "what": "bell tower", "look": kin}, where="low")
    m = buildings.assemble([j], ["a"])
    P, K = m["position"], m["kind"]
    lights = P[(K == o.HOLE) | (K == o.GLASS)][:, 1]
    assert 90 < P[:, 1].max() < 97 and all(((lights > y) & (lights < y + 9)).any() for y in (40, 48, 56, 63)), "open lights on every storey"


def test_a_town_hall_with_nothing_but_its_name_is_seen_as_one():
    """Leuven's, the most carved of them all: "civic" on the map, ten metres high, and one was shown the church across the street."""
    from types import SimpleNamespace as NS
    f = lambda name, g, **p: NS(name=name, geom=g, props=p)
    hall = f("Stadhuis van Leuven", shapely.box(0, 0, 50, 36), subtype="civic", height=10.1, names={"primary": "Stadhuis van Leuven"})
    near = {"building": [hall, f("Sint-Pieterskerk", shapely.box(0, 60, 80, 100), **{"class": "church"})]}
    w = NS(place={"cc": "BE"}, data={"near": near}, frame=NS(lat=50.8790, lon=4.7009))
    assert landmarks.signed_halls(w) == 1 and landmarks.signed_halls(w) == 0
    assert hall.props["class"] == "townhall" and hall.props["height"] == 21
    raw = [(dict(q.props, name=q.name), q.geom, True) for q in near["building"]]
    assert landmarks.town_halls(w, raw) == 1 and raw[0][0]["cloth"] and raw[0][0]["height"] == 21


def test_the_old_hall_in_a_block_of_offices_is_a_house_of_its_own():
    """Leuven's stands at the corner of a block that the town has filled since, and the map draws the turrets at its corners. The laser's height is of its steep roof."""
    from types import SimpleNamespace as NS
    round_ = lambda x, z: ({"roof_shape": "pyramidal", "height": 40.0}, shapely.Point(x, z).buffer(1.5))
    parts = [({"height": 33.0, "roof_shape": "hipped"}, shapely.box(0, 0, 30, 14)), *[round_(x, z) for x in (-1, 31) for z in (0, 14)], ({"height": 12.0}, shapely.box(0, 16, 30, 40))]
    p = {"id": "a", "name": "Stadhuis van Leuven", "class": "townhall", "subtype": "civic", "by_name": True, "height": 33.0, "has_parts": True, "parts": parts}
    raw = [(p, shapely.box(-3, -3, 33, 40), True), ({"id": "b", "class": "church"}, shapely.box(0, 60, 80, 100), True)]
    assert landmarks.town_halls(NS(place={"cc": "BE"}, frame=NS(lat=50.8790, lon=4.7009)), raw) == 1 and len(raw) == 3
    (rest, offices, *_), (hall, g, *_) = raw[0], raw[2]
    assert hall["cloth"] and hall["eaves"] == 21 and len(hall["turrets"]) == 4 and 400 < g.area < 470
    assert not rest.get("name") and not rest.get("cloth") and offices.intersection(g).area < 1
