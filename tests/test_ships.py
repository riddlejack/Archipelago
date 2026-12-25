"""Ships the map keeps among its buildings."""
import math

import numpy as np
import shapely
import shapely.affinity

from photocopy import ships, warship

HULL = shapely.Polygon([(0, 0), (12, -7), (60, -8), (96, 0), (60, 8), (12, 7)])


def test_known_by_name_and_shape():
    assert ships.afloat(dict(name="HMS Belfast"), HULL) and ships.afloat(dict(name="USS Midway Museum"), HULL) and ships.afloat(dict(name="S/S Klondike"), HULL)
    for name in ("SS Peter and Paul", "Msida Parish Church", "St Olave's House", "MSC Building"):
        assert not ships.afloat(dict(name=name), shapely.box(0, 0, 60, 14)), name
    assert not ships.afloat(dict(name="SS Peter and Paul", subtype="religious"), HULL)
    assert not ships.afloat(dict(name="HMS Victory House"), shapely.box(0, 0, 30, 20))


def test_known_by_shape_alone_in_the_water():
    assert ships.hull(dict(name="Tattershall Castle"), HULL)
    assert not ships.hull({}, shapely.box(0, 0, 96, 15)) and not ships.hull({"class": "houseboat"}, HULL)  # a pier's shed ends square


def test_stands_whole():
    for parts in ([], [(dict(height=7.0), HULL), (dict(height=14.0), shapely.box(30, -4, 50, 4)), (dict(height=30.0, roof_height=16.0, roof_shape="pyramidal"), shapely.Point(40, 0).buffer(1.6)), (dict(height=12.0, roof_height=3.0, roof_shape="skillion", roof_direction=90.0), shapely.box(70, -1, 72, 1))]):
        M = ships.raise_ship(dict(p=dict(name="MV Example"), g=HULL, parts=parts, at=2.0, colour=None))
        P = np.array(M.P)
        assert np.isfinite(P).all() and P[:, 1].min() < 1.0 and P[:, 1].max() > 12 and len(M.members) > 20
        assert max(m[4 + 1] for m in M.members) > 20 and math.isclose(np.linalg.norm(np.array(M.N), axis=1).max(), 1, abs_tol=1e-6)


def outline(long, broad):
    t = np.linspace(0, 1, 30)
    w = np.interp(t, [0, .03, .15, .35, .65, .85, .95, 1], [.3, .55, .85, 1, 1, .75, .35, .02]) * broad / 2
    return shapely.affinity.rotate(shapely.Polygon([*zip(t * long, w), *zip(t[::-1] * long, -w[::-1])]), 33, origin=(0, 0))


def raised(name, long, broad, near=True, at=2.0):
    g = outline(long, broad)
    return warship.raise_warship(dict(p=dict(name=name), g=g, parts=[], at=at, colour=None), name, near), g


def test_sorts_of_warship():
    for name, long, broad, what in (("HMS Belfast", 187, 21, "belfast"), ("USS Kidd", 115, 12, "destroyer"), ("USS Salem", 218, 23, "cruiser"), ("USS Iowa", 270, 33, "battleship"), ("USS Intrepid Museum", 266, 45, "carrier"),
                                    ("USS Pampanito", 95, 8.3, "submarine"), ("HMS Victory", 69, 16, None), ("USS Constitution", 62, 13, None)):
        assert warship.kind(name, long, broad) == what, name


def test_warships_stand_on_the_water_inside_their_outline():
    for name, long, broad in (("HMS Belfast", 187, 21), ("HMS Cavalier", 111, 10.9), ("USS Iowa", 270, 33), ("USS Pampanito", 95, 8.3)):
        M, g = raised(name, long, broad)
        P, N, T = np.array(M.P), np.array(M.N), np.array(M.T)
        assert np.isfinite(P).all() and np.isfinite(N).all() and np.allclose(np.linalg.norm(N, axis=1), 1, atol=1e-4), name
        assert 2 - 6 < P[:, 1].min() < 2 - .5 and P[:, 1].max() > 2 + 8, name  # its skin goes under the water it lies in, and it stands well over it
        low = P[(P[:, 1] < 2 + 3)]  # the hull itself: guns, boats, flags and gangways may reach out over the side
        assert shapely.contains_xy(g.buffer(1.8), low[:, 0], low[:, 2]).mean() > .995, name
        turns = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        assert ((turns * N[T].sum(1)).sum(1) > -1e-6).mean() > .9999, name  # every face is wound the way it looks
        assert len(M.T) + 12 * len(M.members) < 130000, name
        far, _ = raised(name, long, broad, False)
        assert len(far.T) < 6000 and len(far.members) < 60, name


def test_a_hull_looks_outward():
    M, g = raised("HMS Belfast", 187, 21)
    P, N, T = np.array(M.P), np.array(M.N), np.array(M.T)
    mid, n = P[T].mean(1), N[T].mean(1)
    on = (mid[:, 1] < 2 + 2.5) & (np.abs(n[:, 1]) < .5)
    mid, n = mid[on], n[on]
    ahead = np.array([math.cos(math.radians(33)), math.sin(math.radians(33))])
    side = (mid[:, 0] * -ahead[1] + mid[:, 2] * ahead[0])
    out = n[:, 0] * -ahead[1] + n[:, 2] * ahead[0]
    big = np.abs(side) > 6
    assert (side[big] * out[big] > 0).mean() > .97


def test_camouflage_meets_on_the_plate():
    paint = warship.Paint("#aaaaaa", (), [("#111111", [(0, 0), (5, 0), (5, 5), (0, 5)]), ("#222222", [(3, 0), (9, 0), (9, 5), (3, 5)])])
    got = paint.cut(np.array([(2, 1), (10, 1), (10, 2), (2, 2)], float), 1)
    area = {}
    for c, p in got:
        area[c] = area.get(c, 0) + shapely.Polygon(p).area
    assert math.isclose(area["#111111"], 1) and math.isclose(area["#222222"], 6) and math.isclose(area["#aaaaaa"], 1)
    assert paint.at(4, 1, 1) == "#222222" and paint.at(4, 1, -1) == "#aaaaaa"


def test_parts_the_map_has_become_guns_funnels_and_masts():
    box = lambda x, z, l, w: shapely.box(x - l / 2, z - w / 2, x + l / 2, z + w / 2)
    ship = outline(190, 20)
    part = lambda g, **k: (k, shapely.affinity.rotate(g, 33, origin=(0, 0)))
    parts = [part(box(150, 0, 9, 8), height=11.0), *[part(box(157, z, 4, .5), height=13.0, roof_shape="skillion", roof_height=2.0, roof_direction=33.0 - 90) for z in (-2, 0, 2)], part(box(120, 0, 20, 12), height=19.0), part(box(120, 0, 30, 14), height=11.0),
             part(shapely.Point(90, 0).buffer(2.2), height=22.0), part(shapely.Point(110, 0).buffer(1.8), height=32.0, roof_shape="pyramidal", roof_height=13.0), part(box(70, 0, 20, 10), height=11.0), part(box(45, 0, 12, 9), height=11.0), part(box(30, 0, 10, 9), height=10.0)]
    M = warship.raise_warship(dict(p=dict(name="HMS Example"), g=ship, parts=parts, at=0.0, colour=None), "HMS Example", True)
    P = np.array(M.P)
    far = P @ np.array([math.cos(math.radians(33)), 0, math.sin(math.radians(33))])
    muzzles = far[(P[:, 1] > 9.5) & (P[:, 1] < 13) & (far > 157) & (far < 175)]
    assert len(muzzles) > 60  # three barrels reach out before the turret
    assert P[:, 1].max() > 33 and warship.SOOT in M.C  # a mast with its pole, and a funnel black at the top
    assert len(M.T) + 12 * len(M.members) < 130000


def test_what_stands_in_for_a_ship_does_not_show_through_her_sides():
    for name, long, broad in (("HMS Belfast", 187, 21), ("HMS Cavalier", 111, 10.9), ("USS Iowa", 270, 33)):
        M, g = raised(name, long, broad, False, 0.0)
        low = ships.core(dict(name=name), g)
        P, T = np.array(M.P), np.array(M.T)
        hull = P[(P[:, 1] > .7) & (P[:, 1] < 1.1)][:, [0, 2]]  # the top of the black band, all round her
        assert low.area > .3 * g.area and not shapely.contains_xy(low, hull[:, 0], hull[:, 1]).any(), name
    assert ships.core(dict(name="MV Example"), outline(80, 12)).equals(outline(80, 12).buffer(-2.5))
