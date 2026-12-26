"""Where a river ends and the sea begins, on a coast made up for the purpose."""
from types import SimpleNamespace

import numpy as np
import pytest
import shapely

from photocopy import flora, surface, water
from photocopy.raster import Grid


class Coast:
    """Sea south of z = 0. North of it a river 200 m wide, and the ground it lies in."""
    origin_elevation = 5.0

    def __init__(self, bed):
        self.grids = [Grid(512, 512, 0, 0), Grid(2048, 512, 0, 0), Grid(8192, 512, 0, 0)]
        self.data, self.ground = {}, []
        for g in self.grids:
            x, z = np.broadcast_arrays(*g.centres())
            self.ground.append(np.where((np.abs(x) < 100) | (z > 0), bed(-z), 4.0).astype(np.float32) - self.origin_elevation - water._curve(g).astype(np.float32))

    def height(self, x, z):
        return self.grids[2].sample(self.ground[2], x, z)


SEA = shapely.box(-8000, 0, 8000, 8000)


def _river(**more):
    return dict(poly=shapely.box(-100, -4000, 100, 0), kind="river", cls="river", name="Test River") | more


def test_a_tidal_river_is_sea_at_whatever_tide_it_was_measured():
    for low in (-1.8, -.7, 0., 1.5):
        w, out = Coast(lambda up: low + 0 * up), [_river()]
        sea = water._tidal(w, out, SEA)
        assert not out and sea.contains(shapely.Point(0, -3000)) and w.data["tidal"] == ["Test River"]


def test_a_river_that_comes_down_to_the_sea_stays_a_river():
    w, out = Coast(lambda up: np.maximum(up, 0) * .004), [_river()]
    assert water._tidal(w, out, SEA) is SEA and len(out) == 1


def test_a_pond_behind_the_beach_and_a_pool_are_not_sea():
    w = Coast(lambda up: -.5 + 0 * up)
    out = [dict(poly=shapely.box(-40, -90, 40, -10), kind="pond", cls="pond", name=None), dict(poly=shapely.box(-10, -8, 10, -1), kind="human_made", cls="swimming_pool", name=None)]
    assert water._tidal(w, out, SEA) is SEA and len(out) == 2


def test_a_reservoir_behind_a_barrage_is_not_sea():
    w, out = Coast(lambda up: -.5 + 0 * up), [dict(poly=shapely.box(-900, -900, 100, -5), kind="reservoir", cls="reservoir", name="Marina Reservoir")]
    assert water._tidal(w, out, SEA) is SEA and len(out) == 1


def test_the_foot_of_a_bridge_has_no_beach():
    g = Grid(256, 512, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    both = ~((np.abs(x) < 20) & (np.abs(z) < 10)) & ~((np.abs(x - 150) < 20) & (np.abs(z) < 10))
    foot = type("F", (), dict(geom=shapely.box(-20, -10, 20, 10), props={}, name=None))()
    w = type("W", (), dict(data=dict(near=dict(building=[foot]), mid={})))()
    got = water._piers(w, g, both)
    assert got[256, 256] and not got[256, 406]  # the island beside it was not built


def test_nobody_sees_far_into_an_estuary():
    seen = np.array([.05, .06, .045])
    clear, murky = water.ocean(seen)[1], water.ocean(seen, estuary=True)[1]
    assert min(murky) > .7 and max(clear) < .6


def test_a_town_plants_what_its_own_register_counts():
    top = lambda lat, lon, up: [t.latin for t, _ in flora.trees(flora.at(lat, lon), up)["town"][:4]]
    assert "Platanus x hispanica" in top(40.7756, -73.9707, 30) and "Quercus palustris" in top(40.7756, -73.9707, 30)
    assert "Acer saccharinum" in top(41.88, -87.63, 180) and "Gleditsia triacanthos" in top(39.74, -104.99, 1600)


def test_stones_never_dam_a_river():
    run = np.zeros((200, 40), bool)
    run[:, 5:35] = True
    bar = np.zeros_like(run)
    bar[90:110] = run[90:110]  # the light says stones from bank to bank
    dry = np.where(bar, .8, 0.)
    dry[:, 20:24] *= .3  # but wetter in one place
    from scipy import ndimage
    way = water._thread(run, bar, dry, 1.0)
    assert ndimage.label(run & ~(bar & ~way))[1] == 1
    assert way[100, 21] and not way[100, 32]


def test_a_shoreline_runs_evenly_and_a_slit_between_two_outlines_is_water():
    i, j = np.mgrid[:80, :80]
    wet = (i - .4 * j) < 30  # an oblique shore, in steps
    wet[:, 20] &= i[:, 20] > 12  # a slit a cell wide, where two outlines leave a gap
    inside, told = water._line(wet, 1.2)
    assert (inside[:12, 20] > 0).all() and told[2:10, 20].all()
    true = (30 - (i - .4 * j)) / np.hypot(1, .4)
    near = told & (np.abs(true) < 1) & (j > 28) & (j < 74)
    assert np.ptp((inside - true)[near]) < .2  # where the cells alone are off by as much as one
    thread = np.zeros((40, 40), bool)
    thread[19:21] = True
    assert not water._line(thread, 1.2)[1].any()  # a brook would be lost: left as it is


def test_a_river_bank_is_sheer_under_the_turf_and_a_lawn_by_the_water_is_not():
    from types import SimpleNamespace
    g = Grid(128, 256, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    wet = np.abs(x) < 30
    # west of the river a mound four metres high, as a laser leaves it; east of it a lawn that rises slowly
    west, east = np.clip((-30 - x) * .7, 0, 4), np.clip((x - 30) * .12, 0, 4)
    h = np.where(wet, -2, np.where(x < 0, west, east)).astype(np.float32)
    no = np.zeros(h.shape, bool)
    w = SimpleNamespace(grids=[g], ground=[h.copy()], place={"lat": 43.0}, data=dict(
        wet={0: wet}, ice={0: None}, bank={0: ~no}, water_level=[np.zeros_like(h)], water_flow=[(np.zeros_like(h), wet * 1.0)], covers=[np.full(h.shape, 30)]))
    water.cut_banks(w)
    now = w.ground[0]
    assert np.abs(now - h)[:, 158:].max() < 0.05 and np.abs(now - h)[wet].max() == 0
    fall = np.abs(np.diff(now[:, :98], axis=1))[20:-20].max(1)
    assert np.median(fall) > 1.0 and np.abs(np.diff(h[:, :98], axis=1)).max() < 0.75
    assert (np.diff(now[20:-20, :98], axis=1) < 0.35).all()  # and nowhere a wall that stands free of the land behind it
    # where a town has walled the river, nothing is eaten away
    w.ground, w.data["embanked"] = [h.copy()], [(np.array([[-31.0, -130.0], [-31.0, 0.0]]), np.full(2, 4.0), np.zeros(2), True, False)]
    water.cut_banks(w)
    moved = np.abs(w.ground[0] - h)[:, 85:98].max(1)
    assert moved[z[:, 0] < -10].max() < 0.05 and np.median(moved[(z[:, 0] > 10) & (z[:, 0] < 50)]) > 0.3


def test_the_ground_behind_a_quay_wall_is_no_cut_bank():
    from types import SimpleNamespace
    g = Grid(128, 256, 0, 0)
    x, _ = np.broadcast_arrays(*g.centres())
    wet = np.abs(x) < 30
    h = np.where(wet, -2, np.clip((np.abs(x) - 30) * .7, 0, 4)).astype(np.float32)
    wall = (np.array([[-30.5, -120.], [-30.5, 120.]]), 4.0, -2.0, False, False)
    w = SimpleNamespace(grids=[g], ground=[h.copy()], place={"lat": 51.5}, data=dict(
        wet={0: wet}, ice={0: None}, bank={0: ~wet}, water_level=[np.zeros_like(h)], water_flow=[(np.zeros_like(h), wet * 1.0)], covers=[np.full(h.shape, 30)], embanked=[wall]))
    water.cut_banks(w)
    moved = np.abs(w.ground[0] - h)
    assert moved[20:-20, 95:98].max() < .05 < moved[20:-20, 158:166].max()  # the free bank over the way is cut


def test_the_weed_on_a_clear_rivers_bed_is_no_gravel_bar():
    from types import SimpleNamespace
    g = Grid(128, 256, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    run = np.abs(x) < 40
    spit, weed = run & (x > 0) & (z > 60), run & (z < 0)  # stones that lie dry, and shallows as light as they are, which send no infrared back
    of = lambda water, stone, shoal, grass: np.where(spit, stone, np.where(weed, shoal, np.where(run, water, grass))) + np.random.default_rng(3).normal(0, .002, run.shape)
    w = SimpleNamespace(grids=[g], ground=[np.zeros(run.shape, np.float32)], origin_elevation=30, data=dict(infrared=[(of(.03, .09, .10, .08), of(.02, .12, .08, .35))]))
    bar = water._bars(w, 0, run, [])
    assert bar[spit].mean() > .7 and bar[weed & (np.abs(x) < 25)].mean() < .02


def test_a_bridge_seen_from_above_is_no_gravel_bar():
    from types import SimpleNamespace
    import shapely
    g = Grid(128, 256, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    run = np.abs(x) < 40
    spit, deck = run & (x > 0) & (z > 60), np.abs(z) < 11  # stones that lie there, and a road over the river, of one colour
    of = lambda water, stone, grass: np.where(spit | deck, stone, np.where(run, water, grass)) + np.random.default_rng(3).normal(0, .002, run.shape)
    w = SimpleNamespace(grids=[g], ground=[np.zeros(run.shape, np.float32)], origin_elevation=30, data=dict(
        infrared=[(of(.03, .09, .08), of(.02, .12, .35))], bridges=[SimpleNamespace(outline=shapely.box(-60, -11, 60, 11))]))
    bar = water._bars(w, 0, run, [])
    under = np.abs(z) < 9
    assert bar[spit].mean() > .7 and not bar[under & (np.abs(x) < 30)].any()
    w.data["bridges"] = []
    assert water._bars(w, 0, run, [])[under & (np.abs(x) < 30)].any()  # as it was
    house = lambda x, z: SimpleNamespace(geom=shapely.box(x, z, x + 12, z + 16))
    w.data["near"] = {"building": [house(s * 60 - 6 + dx * s, z) for s in (-1, 1) for dx in (0, 18, 36, 54) for z in range(-120, 110, 20)]}
    bar = water._bars(w, 0, run, [])  # and between a town's houses there are no spits at all
    assert bar is None or not bar.any()
    w.data["near"] = {"building": [], "water": [SimpleNamespace(geom=shapely.LineString([(0, -120), (0, 120)]), props={"class": "fairway"})]}
    assert water._bars(w, 0, run, []) is None  # nor where ships go: those are boats at a quay


def test_an_arm_of_a_lake_in_the_hills_is_no_sea_nor_is_a_salt_lake_below_it():
    from types import SimpleNamespace
    rings, box = [Grid(512, 256), Grid(4096, 256), Grid(32768, 512)], shapely.box(-3000, -2000, 3000, 2000)
    of = lambda id, **p: SimpleNamespace(geom=box, name=None, props=dict(id=id, **p))
    look = lambda high, *what: water._bodies(SimpleNamespace(grids=rings, origin_elevation=high, ground=[np.zeros((g.n, g.n), np.float32) for g in rings], data=dict(near={}, mid=dict(water=list(what)))))
    lake, bay, salt = of("lake", subtype="lake", **{"class": "lake"}), of("arm", **{"class": "bay"}), of("salt", subtype="lake", is_salt=True, **{"class": "lake"})
    out, sea = look(310, lake, bay)  # Queenstown
    assert sea is None and [q["id"] for q in out] == ["lake"]
    assert look(1, bay)[1] is not None and look(-60, bay)[1] is not None  # a survey may tell the bed of a real one
    for high in (1280, -431):  # the Great Salt Lake, the Dead Sea
        out, sea = look(high, salt)
        assert sea is None and [q["id"] for q in out] == ["salt"]
    assert look(0, salt)[1] is not None  # a lagoon


def test_a_fountain_basin_is_no_pond_and_a_small_pond_lies_at_the_height_the_finer_survey_gives_it():
    from types import SimpleNamespace
    ring, basin = Grid(512, 1024), shapely.Point(40, 30).buffer(5)
    of = lambda geom, id, **p: SimpleNamespace(geom=geom, name=None, props=dict(id=id, **p))
    w = SimpleNamespace(grids=[ring, Grid(4096, 1024), Grid(32768, 2048)], data=dict(mid={}, near=dict(
        infrastructure=[of(basin, "a", **{"class": "fountain"})], water=[of(basin, "b", **{"class": "water"}), of(shapely.Point(-60, 0).buffer(5), "c", **{"class": "pond"})])))
    assert [q["id"] for q in water._bodies(w)[0]] == ["c"]
    level = np.full(80, 3.2)
    assert water.fall_ok(level, whole=True) and not water.fall_ok(level) and not water.fall_ok(np.linspace(0, 4, 80), whole=True)


def test_a_river_goes_on_under_a_station_the_map_leaves_out():
    import shapely
    of = lambda x0, x1, z0=0, z1=200: dict(poly=shapely.box(x0, z0, x1, z1), kind="river", cls="river", name=None, id=f"{x0}")
    line = shapely.LineString([(-900, 100), (900, 90)])
    got = water._joined([of(-800, 0), of(35, 800)], [line])
    assert len(got) == 1 and got[0]["poly"].contains(shapely.box(-1, 20, 36, 180)) and got[0]["poly"].area < 1610 * 200
    assert len(water._joined([of(-800, 0), of(35, 800)], [shapely.LineString([(-900, 500), (900, 500)])])) == 2  # two basins with a dam between
    assert len(water._joined([of(-800, 0), of(95, 800)], [line])) == 2


def test_a_reservoir_with_a_roof_on_it_shows_no_water():
    from photocopy.sources.overture import Feature
    pond = lambda **tags: Feature(shapely.box(0, 0, 60, 60), dict(id="a", subtype="pond", source_tags=list(tags.items()) or None))
    assert not water.seen(pond(natural="water", covered="yes", water="reservoir")) and not water.seen(pond(location="underground"))
    assert water.seen(pond(natural="water", covered="no")) and water.seen(pond())


def test_a_lake_stands_as_high_in_every_ring():
    """Crater Lake: the middle ring's survey had it two metres over the near one's, and a step ran across it."""
    grids = [Grid(128, 256, 0, 0), Grid(1024, 256, 0, 0), Grid(4096, 128, 0, 0)]
    w = SimpleNamespace(grids=grids, ground=[np.full((g.n, g.n), 5.0 + 2 * i, np.float32) for i, g in enumerate(grids)])
    lake, pond, river = dict(poly=shapely.box(-900, -900, 900, 40), kind="lake"), dict(poly=shapely.box(300, 300, 400, 400), kind="pond"), dict(poly=shapely.box(-30, 40, 30, 900), kind="river")
    for q, i in ((lake, "a"), (pond, "b"), (river, "c")):
        q.update(cls="water", id=i)
    water._one_level(w, [lake, pond, river])
    assert abs(lake["level"] - 5) < .1 and lake["one"] and "level" not in pond and "level" not in river


def test_a_pool_that_masons_laid_is_told_from_a_hollow():
    """The long basin by the Eiffel Tower was as deep as the lawn round it let it be, and grass came up through it in a strip."""
    ring = shapely.Point(0, 0).buffer(9)
    odd = shapely.Polygon([(0, 0), (30, 4), (44, 20), (20, 16), (9, 31)])
    pool = lambda p, cls="basin": dict(poly=p, kind="reservoir", cls=cls, id="a")
    assert water._masoned(pool(ring)) and water._masoned(pool(shapely.box(0, 0, 40, 9))) and water._masoned(pool(odd), town=True)
    assert not water._masoned(pool(odd)) and not water._masoned(pool(ring, "pond"), town=True)


def test_two_rings_of_a_river_meet_edge_to_edge(world, bundle):
    import json
    import shapely
    from photocopy import squeeze
    d = json.loads((bundle / "world.json").read_text(encoding="utf-8"))
    q, r = d["water"], d["rings"][0]
    read = lambda f, t: np.frombuffer(squeeze.unpack((bundle / f).read_bytes()), t).reshape(-1, 3)
    T = read(q["position"], np.float32)[read(q["index"], np.uint32)][:, :, [0, 2]]
    out = (np.maximum(abs(T[:, :, 0] - r["cx"]), abs(T[:, :, 1] - r["cz"])) > r["half"] + .05).any(1)  # what belongs to the outer rings
    inside = np.maximum(abs(T[out][:, :, 0] - r["cx"]), abs(T[out][:, :, 1] - r["cz"])).min(1)
    assert out.any() and not (inside < r["half"] - .05).any()


def test_a_river_between_quays_lies_level_whatever_boats_the_survey_met_and_a_brook_still_falls():
    rng = np.random.default_rng(2)
    wet = np.zeros((300, 60), bool)
    wet[:, 20:45] = True
    along = np.arange(300)[:, None] * np.ones(60)
    town = np.where(wet, -1.0 + .25 * np.repeat(rng.standard_normal(30), 10)[:, None], 3.0)
    town[80:110, 20:45] += 2.5  # a barge from bank to bank, or a deck
    lev, fx, fz = water._run(wet, town, 2.0)
    assert np.ptp(lev[wet]) < .01 and -1.4 < lev[wet].mean() < -.7
    lev, _, fz = water._run(wet, np.where(wet, .004 * 2 * along, 5.0) + .05 * rng.standard_normal(wet.shape), 2.0)
    assert 1.8 < lev[290, 30] - lev[10, 30] < 2.8 and np.median(fz[wet]) < 0


def test_a_row_of_boats_that_the_survey_made_a_mound_of_is_no_island():
    drawn, cover = np.zeros((200, 200), bool), np.full((200, 200), 50, np.uint8)
    drawn[60:140] = True
    cover[60:140] = 80
    cover[90:110, 20:60] = 10  # an island with trees that the map forgot
    boats = water._boats(drawn, cover, 1.0)
    assert boats[100, 120] and boats[70, 40] and not boats[100, 40] and not boats[55].any() and not boats[61].any()
    assert not water._boats(drawn, None, 1.0).any()


def test_a_stone_in_a_river_trails_a_wake_and_winds_up_no_rings():
    m = np.ones((120, 120), bool)
    m[58:62, 38:42] = False
    whole, stones = water._whole(m, 1.0)
    assert whole.all() and len(stones) == 1
    u = np.zeros((120, 120, 2))
    u[..., 0] = 1.6
    t = water._wakes(stones, u, 1.0)
    assert t[:, :36].max() < .05 and t[50:70, 45:60].max() > .3  # below it, not above
    assert t[60, 55] < .5 * t[:, 55].max()  # a V: open in the middle
    edge = water._wakes([(3, 4, 3.0), (118, 116, 3.0)], u, 1.0)  # one whose wake runs out of the picture (Niagara)
    assert edge.shape == t.shape and edge[:12, 8:20].max() > .3
    n = np.random.default_rng(1).normal(size=(120, 120))
    a = water._along(n, u, 1.0)
    assert np.abs(np.diff(a, axis=1)).mean() < 1.05 * np.abs(np.diff(a, axis=0)).mean()


def test_a_river_runs_on_to_the_edge_of_its_ring():
    from types import SimpleNamespace
    from photocopy.raster import closed
    hole = np.zeros((200, 200), bool)
    hole[80:120] = True
    seen = SimpleNamespace(measured=~hole)
    lab, _ = water._dark(seen, hole.astype(int), np.zeros(hole.shape, np.float32), 1.0)
    assert (lab[85:115] > 0).all()
    hole[90:93, 50:53] = False  # and a gap is still closed
    assert closed(hole, 2)[80:120].all() and not closed(hole, 2)[:80].any()


def test_where_a_flight_ended_is_no_water():
    lab, measured = np.zeros((300, 300), int), np.ones((300, 300), bool)
    lab[100:200] = 1  # a river across the map, half of it past the border the laser stopped at
    measured[:, 150:] = False
    G = np.where(lab > 0, -14, 0).astype(np.float32)
    seen = SimpleNamespace(measured=measured)
    was, ground = water._dark(seen, lab, G, 8.0)
    assert (was == lab).all() and (ground == G).all()


def test_a_harbour_wall_keeps_the_swell_out():
    wet = np.ones((200, 200), bool)
    wet[:40] = False  # land to the north, and a swell from the south
    wet[80:84, 40:120] = False  # a wall lying before it
    m, e = water._let_in(wet, 2, np.radians(0))
    assert m.shape == (100, 100) and e[70, 50] > .95  # out at sea
    assert e[30, 40] < .45 < e[25, 90]  # behind the wall, and past its end


def test_the_sea_has_the_waves_of_its_hour(monkeypatch):
    from types import SimpleNamespace as N

    from photocopy.sources import weather

    n = 400
    sea = np.zeros((n, n), bool)
    sea[n // 2 + 2:] = True  # open to the south
    w = N(grids=[None, None, Grid(20000, n)], data={"water_sea": [None, None, sea], "weather": {}}, frame=N(lat=43., lon=-70., latlon=lambda x, z: (43 - z / 111000, -70.)), when=None)
    monkeypatch.setattr(weather, "sea", lambda lat, lon, t: None)
    guess = water._open_sea(w)
    assert guess["swell"] > 1.5 and abs(guess["toward"]) % 360 < 10 and w.data["waves_then"] is None
    monkeypatch.setattr(weather, "sea", lambda lat, lon, t: dict(wave_height=.5, wave_period=6., wave_direction=150))
    calm = water._open_sea(w)
    assert .3 < calm["swell"] <= .5 and calm["period"] < 7 and calm["toward"] == 330
    monkeypatch.setattr(weather, "sea", lambda lat, lon, t: dict(wave_height=.5, wave_period=6., wave_direction=0))
    assert abs(water._open_sea(w)["toward"]) % 360 < 10  # what runs off the land is not what breaks here


def test_a_lump_at_a_town_quay_goes_down_to_the_bed(monkeypatch):
    """A river held level by a lock between walls: a grid cell half on the wall is no ground to stand in the water; the quay itself stays."""
    from types import SimpleNamespace as N

    from photocopy import folk

    monkeypatch.setattr(folk, "where", lambda w: N(town=.9))
    h = np.full((40, 40), 5.)
    h[:, :20] = -4.
    h[18:21, 20] = 1.  # the half cells
    wet, lev = np.zeros((40, 40), bool), np.zeros((40, 40))
    wet[:, :20] = True
    h[5:15, 8], wet[5:15, 8] = 2., False  # a sheet of piles out in the river
    w = N(data={"held": True, "wet": {0: wet}, "water_level": [lev, None, None], "water_sea": [wet.copy()], "water_wet": [np.zeros_like(wet)]}, ground=[h], grids=[N(cell=1.)])
    water.stumps(w)
    assert (w.data["water_sea"][0] == w.data["wet"][0]).all() and not w.data["water_wet"][0].any()  # (or there is no sheet over it)
    assert (h[18:21, 20] < -1).all() and wet[18:21, 20].all()
    assert (h[:, 22:] == 5).all() and (h[:, 8] < -1).all()
    w.data = {}
    water.stumps(w)  # and where no river is held there is nothing to do


def test_a_river_an_old_photo_moved_reaches_the_rim_of_the_map():
    from scipy import ndimage

    from photocopy.channel import _tidy
    m = np.zeros((60, 60), bool)
    m[20:40] = True
    for by in (ndimage.binary_opening, ndimage.binary_closing):
        assert (_tidy(by, m) == m).all()


def test_a_broad_river_does_not_leave_through_its_bank():
    from photocopy.raster import Grid
    from photocopy.water import _pieces
    n = 720
    y, x = np.mgrid[:n, :n].astype(float)
    r = np.hypot(x, y)  # a quarter turn, in by one edge and out by the other, and wide enough to be worked out at half size
    wet = (r > 440) & (r < 600)
    way = np.arctan2(y, x)
    assert wet.sum() > 60000
    lr = wet.astype(int)
    (box, c, L, u, v), = _pieces(lr, np.where(wet, -2 * way, 3), None, Grid(n / 2, n, 0, 0))
    along = (-np.sin(way) * 1)[box] * u + np.cos(way)[box] * v
    speed = np.hypot(u, v)
    assert (along[c] / speed[c]).min() > .8


def test_a_pool_is_level_and_reaches_in_under_its_fall():
    """The map drew the pool's edge five metres short of the fall, and the survey a slope of grass between them."""
    g = Grid(48, 96, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    wet = (np.hypot(x, z - 24) < 19) | (np.abs(x) < 5) & (z > 30)
    ground = np.where(z < 0, 50.0, np.where(wet, 9.0, 11.0)).astype(np.float32)
    lev = np.where(wet, 10 + .02 * np.maximum(30 - z, 0), 0).astype(np.float32)
    sheet = np.zeros((4, 8), np.float32)
    sheet[:, 1], sheet[:, 7] = [50, 10.6, 50, 10.4], [0, 1, 0, 1]
    f = dict(foot=[0.0, 10.0, 0.0], way=[0.0, 1.0], wide=16.0, high=40.0, verts=sheet)
    zero = np.zeros_like(lev)
    now, level, *_ = water._plunge(g, f, wet, lev, wet.copy(), zero, zero, ground, np.zeros_like(wet), np.zeros_like(lev))
    under = (np.abs(x) < 7) & (z > 0) & (z < 8)
    assert not wet[under].all() and now[under].all()
    near = now & (np.hypot(x, z) < 20)
    assert np.ptp(level[near]) < .25
    assert not now[z < -5].any()  # and not up the cliff
    at = float(np.median(level[near]))
    assert (sheet[1::2, 1] < at).all() and (sheet[::2, 1] == 50).all() and f["foot"][1] <= at  # the water comes down into it


def test_a_bend_is_deep_under_its_outer_bank():
    n, c = 200, 1.0
    x, z = np.meshgrid(np.arange(n) - 20.0, np.arange(n) - 20.0)
    r = np.hypot(x, z)
    m = (r > 80) & (r < 120)  # forty metres wide, a hundred metres round
    d = np.where(m, np.minimum(r - 80, 120 - r), 0)
    for way in (1, -1):  # whichever way it runs
        deep = water._bends(m, d, np.full(m.shape, 40.0), way * -z / np.maximum(r, 1), way * x / np.maximum(r, 1), c)
        mid = (x > 30) & (z > 30)
        assert np.median(deep[mid & (r > 108) & m]) > 1.5 > 1 > np.median(deep[mid & (r < 88) & m])
    straight = np.abs(x - 80) < 20
    d = np.where(straight, 20 - np.abs(x - 80), 0)
    assert np.allclose(water._bends(straight, d, np.full(m.shape, 40.0), np.zeros(m.shape), np.ones(m.shape), c)[60:140], 1, atol=.05)


def test_a_pool_does_not_flood_the_banks_of_a_lower_canal():
    # the Taj Mahal's map draws a pond where the canals cross; its sheet, .2 m higher than theirs, ran along them over the paving
    pond, canal, far, brook = (dict(poly=shapely.box(*b), level=l) for b, l in (((-10, -10, 10, 10), -.34), ((-3, 10, 3, 60), -.56), ((-3, -60, 3, -45), -.56), ((-40, -3, -10, 3), None)))
    g = Grid(64, 128, 0, 0)
    m = water._neighbours(pond, [pond, canal, far, brook], g)
    at = lambda x, z: m[int(z + 64), int(x + 64)]
    assert at(0, 30) and not at(0, 0) and not at(0, -50) and not at(-20, 0)
    assert not water._neighbours(dict(canal, level=-.36), [pond], g).any()  # as good as level: one water


def test_a_small_pond_is_not_the_colour_of_its_bushes():
    clear, bushes = np.array(water.CLEAR["lake"]), np.array([.033, .004, .003])  # as the satellite had the pond before the Sagrada Familia
    pond = water._believed(bushes, clear, .7, 9)
    assert pond[1] > pond[0] and pond[2] > .6 * pond[1]
    pink = np.array([.20, .11, .12])  # a salt lake that is so
    assert np.allclose(water._believed(pink, clear, 1, 200), pink)


def test_a_basin_drained_on_the_satellites_day_tells_nothing_of_its_water():
    m = np.ones((12, 12), bool)
    saw = lambda colour, ir: water._seen(SimpleNamespace(data=dict(sats=[np.tile(np.array(colour), (12, 12, 1))], infrared=[(None, np.full((12, 12), ir))]), grids=[Grid(6, 12)]), 0, m)
    assert saw([.268, .232, .169], .336) is None  # the pond before the Sagrada Familia
    assert np.allclose(saw([.056, .063, .042], .03), [.056, .063, .042])  # the Thames
    assert saw([.176, .141, .092], .15)[0] > .11  # a river as yellow as mud
    assert np.allclose(saw([.035, .049, .042], .04), [.012, .026, .019], atol=.01)  # a lake with the sun on it


def test_pale_stones_are_not_mud():
    granite, mud, flour = np.array([.126, .134, .113]), np.array([.085, .077, .053]), np.array([.070, .092, .085])
    assert water._stones(granite, 18) > .95
    assert water._stones(mud, 18) < .05 and water._stones(flour, 18) < .05
    assert water._stones(granite, 60) == 0  # broad enough for the satellite to see the water itself
    assert water._stones(np.array([.014, .015, .013]), 18) == 0  # dark already


def test_a_lake_milky_with_flour_is_believed():
    assert water._flour(np.array([.013, .066, .092])) == 1  # Moraine Lake in July
    assert water._flour(np.array([.008, .021, .025])) == 0  # deep and clear
    assert water._flour(np.array([.021, .035, .014])) == 0  # green with weed
    assert water._flour(np.array([.024, .077, .079])) > .95  # the Aare between its lakes in July
    assert water._flour(np.array([.02, .032, .027])) < .05  # the Bow under them, clear over its stones


def test_a_lake_on_a_hillside_has_a_shore_and_a_cliff_goes_straight_in():
    g = Grid(64, 128, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    wet = x < 0
    for steep, wall in ((.5, False), (1.6, True)):
        G = np.where(wet, 0, 3 + steep * x).astype(np.float32)  # the survey stands three metres up where the map's shore is
        now = water._eased(g, G, wet, np.zeros_like(wet), np.zeros(wet.shape))
        edge, up = now[64, 64], now[64, 122]
        assert (edge > 3) if wall else (edge < .5 and np.diff(now[64, 64:]).min() > 0)
        assert abs(up - G[64, 122]) < .2


def test_a_river_lays_no_stones_along_a_quay():
    from types import SimpleNamespace
    g = Grid(128, 256, 0, 0)
    x, _ = np.broadcast_arrays(*g.centres())
    wet = np.abs(x) < 30
    h = np.where(wet, -1, 1.0).astype(np.float32)
    see = np.repeat(np.where(wet, .05, np.where(np.abs(x) < 60, .3, .2))[..., None], 3, -1).astype(np.float32)  # bare on both sides
    w = SimpleNamespace(grids=[g], ground=[h], place={"lat": 45.4}, origin_elevation=0, data=dict(
        water_wet=[wet], water_sea=[np.zeros_like(wet)], wet={0: wet}, ice={0: None}, water_level=[np.zeros_like(h)], water_flow=[(np.zeros_like(h), wet * 1.0)], sats=[see], native=[np.full(h.shape, 10.0)], scans=[None],
        embanked=[(np.array([[-30.5, -128.], [-30.5, 128.]]), 1.0, -2.0, False, False)]))
    k = water.banks(w, 0, np.full(h.shape, surface.SOIL))
    assert not (k[:, x[0] < 0] == surface.GRAVEL).any() and (k[:, (x[0] > 32) & (x[0] < 55)] == surface.GRAVEL).mean() > .8


def test_a_river_held_above_a_fall_is_not_held_below_it():
    """Niagara stands level behind its dam, goes over its brink, and runs free fifty metres lower."""
    g = Grid(512, 512, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    runs = np.abs(x) < 120
    ground = np.where(z > -300, 10., -45.) + np.where(runs, 0, 6.) + np.where(z > -300, 0, .02 * (z + 300))
    w = SimpleNamespace(grids=[g], origin_elevation=0., data={"scans": {0: SimpleNamespace(water=runs.astype(float), measured=np.ones_like(runs), ground=ground)}})
    held, level = water._held(w, 0, runs)
    assert level == 10 and held[runs & (z > -270)].all() and not held[z < -330].any()


def test_a_great_tide_over_silt_is_neither_clear_nor_turquoise():
    here = lambda lat, lon: water.stirred(SimpleNamespace(frame=SimpleNamespace(lat=lat, lon=lon)))
    assert here(48.636, -1.5114) == 13 and here(51.5, -2.8) >= 10 and here(44.13, 9.68) == 0 and here(48.707, -4.0) == 0
    seen = np.array([.04, .075, .066])
    (R, G, B), takes = water.ocean(seen, tide=13)
    assert B < R < G < 1.3 * R and min(takes) > 1 > max(water.ocean(seen)[1])


def test_puddles_and_ledges():
    wet = np.zeros((80, 80), bool)
    wet[10:13, 10:14] = wet[40:60, 20:60] = wet[0:3, 70:74] = True  # a puddle, a pool, and the end of something larger
    assert water._puddles(wet, 1.0).sum() == 12
    u = np.zeros((200, 200, 2))
    u[..., 0] = 3  # runs along x, so its ledges lie along the other way
    n = water._ledges(u, 2.0)
    assert 0.1 < (n > 0.3).mean() < 0.45 and 0 <= n.min() and n.max() <= 1
    assert np.abs(np.diff(n, axis=0)).mean() < 0.8 * np.abs(np.diff(n, axis=1)).mean()


def test_a_pond_on_a_slope_stands_behind_a_dam():
    g = Grid(64, 128, 0, 0)
    x, z = (np.broadcast_to(q, (128, 128)) for q in g.centres())
    G = (.12 * x).astype(np.float32)
    wet = np.hypot(x, z) < 18
    lev = np.where(wet, 1., 0).astype(np.float32)
    out = water._dammed(g, G, wet, np.zeros_like(wet), lev, False)
    rim = (np.hypot(x, z) > 18) & (np.hypot(x, z) < 21)
    assert G[rim].min() < -1 and out[rim & (G < 1)].min() > 1 and np.array_equal(out[wet], G[wet])
    assert np.array_equal(out[x < -45], G[x < -45]) and np.hypot(*np.gradient(out, g.cell))[~wet & ~rim].max() < 1.6
    assert np.array_equal(water._dammed(g, G, wet, wet, lev, False), G)  # a river has none


def test_a_cold_inlet_is_dark_green_and_a_tropical_bay_is_not():
    here = lambda lat, lon: water.inlet(SimpleNamespace(frame=SimpleNamespace(lat=lat, lon=lon)))
    assert here(49.2998, -123.1170) and here(47.606, -122.342) and not here(-26.386, 153.09) and not here(49.15, -125.9)  # not the open coast at Tofino
    (R, G, B), takes = water.INLET
    assert G > B > R and min(takes) > .3


def test_a_river_one_cell_wide_from_corner_to_corner_still_runs_to_its_mouth():
    from photocopy import water
    wet = np.zeros((90, 90), bool)
    wet[4:14, 4:40] = True
    for i in range(20):  # a thread that goes on by the corners alone
        wet[14 + i, 40 + i] = True
    wet[34:44, 60:86] = True
    y = np.linspace(80, 60, 90)[None, :].repeat(90, 0)
    lev, _, _ = water._run(wet, y, 2.0)
    assert lev[8, 6] > 77 and lev[38, 82] < 63 and lev[8, 6] > lev[8, 36] > lev[38, 64] > lev[38, 82]


def test_a_ship_on_its_mooring_is_no_island_in_the_river():
    from types import SimpleNamespace as S

    from photocopy import ships
    hull = lambda x, z: shapely.Polygon([(x, z - 6), (x + 70, z - 6), (x + 95, z), (x + 70, z + 6), (x, z + 6), (x - 8, z)])
    named, nameless, eyot, pier = hull(0, 0), hull(200, 10), hull(400, 0), shapely.box(600, -8, 625, 8)
    river = shapely.box(-500, -60, 900, 60).difference(shapely.union_all([named, nameless, eyot, pier]))
    of = lambda geom, **p: S(geom=geom, props=p, name=p.get("name"))
    w = S(data=dict(near=dict(building=[of(named, name="HMS Belfast")], land=[of(eyot, **{"class": "islet"})]), mid={}))
    got = ships.moored(w, river, True)
    assert got.contains(named.centroid) and got.contains(nameless.centroid)
    assert not got.intersects(eyot.buffer(-1)) and not got.intersects(pier.buffer(-1))
    assert not ships.moored(w, river, False).intersects(nameless.buffer(-1))  # out in the country it may well be a bar


def test_no_tree_stands_in_the_stream():
    from photocopy import build
    g = Grid(32, 64, 0, 0)
    wet = np.zeros((64, 64), bool)
    wet[:, 20:40] = True
    ground = np.where(wet, -1.2, 1.0).astype(np.float32)
    ground[:, 38:40] = -.2  # shallow by the east bank
    ground[:, 18:20] = -3.0  # dug away behind the west quay, whose trees stand on its pavement (embank.sunk)
    w = SimpleNamespace(grids=[g], ground=[ground], data=dict(water_wet=[wet], water_level=[np.zeros((64, 64), np.float32)], covers=[None]))
    T = np.array([[-30, 0, 9], [-2, 0, 9], [7, 0, 9], [20, 5, 9], [900, 0, 9], [-13, 0, 9]], np.float32)
    assert build._in_the_stream(w, T).tolist() == [False, True, False, False, False, False]


def test_no_canal_lies_in_a_pit_under_the_canals_it_runs_into():
    # Amsterdam: between high houses the survey guessed a trench, and two stretches of canal lay three metres under all the others
    def piece(x, level, **more):
        return dict(dict(poly=shapely.box(x, 0, x + 180, 25), kind="water", cls="water", name=None, id=str(x), runs=False, level=level), **more)
    row = [piece(0, -.86), piece(200, -3.52), piece(400, -3.06), piece(600, -.87), piece(800, -.86)]
    raised = water._no_sump(row)
    assert {q["id"] for q in raised} == {"200", "400"} and all(abs(q["level"] + .87) < .02 for q in row)
    locks = [piece(0, 4.0), piece(200, 2.0), piece(400, 0.0)]  # down a flight each stretch lies lower than the last, and the lowest has one beside it
    assert not water._no_sump(locks) and [q["level"] for q in locks] == [4, 2, 0]
    river = [piece(0, 3.0), piece(200, 0.0, kind="river"), piece(400, 3.0)]
    ponds = [piece(0, 3.0, cls="pond"), piece(200, 0.0, cls="pond"), piece(400, 3.0, cls="pond")]
    assert not water._no_sump(river) and not water._no_sump(ponds)


def test_a_towns_canals_stand_as_high_as_the_survey_has_them_where_it_saw_the_water():
    """Bruges: boats, trees and houses made up the survey's heights in most of its canals, and the water stood a metre too high, at the doorsills."""
    grids = [Grid(256, 512, 0, 0), Grid(1024, 256, 0, 0)]
    x, z = grids[0].centres()
    x, z = np.broadcast_arrays(x, z)
    rough = np.random.default_rng(4).uniform(-2.0, 0, x.shape)
    ground = np.zeros(x.shape, np.float32)
    ground[z < -100] = -2.1                                    # broad and seen
    ground[(np.abs(z + 40) < 60) & (z >= -100)] = rough[(np.abs(z + 40) < 60) & (z >= -100)]  # nothing but boats
    ground[(z >= 20) & (z < 70)] = (.3 * rough - .3)[(z >= 20) & (z < 70)]  # narrow: nearly as flat as its banks
    ground[z > 150] = 1.2                                      # above a lock
    canal = lambda *b, **more: dict(dict(poly=shapely.box(*b), kind="canal", cls="canal", name=None, id=str(b)), **more)
    out = [canal(-200, -140, 200, -108), canal(-12, -100, 12, 18), canal(-9, 24, 9, 64), canal(-200, 160, 200, 190), canal(100, 24, 130, 60, kind="lake", cls="pond"), canal(-60, 24, -35, 64, kind="river")]
    w = SimpleNamespace(grids=grids, ground=[ground, np.zeros((256, 256), np.float32)], data=dict(native=[np.ones(4), np.ones(4)]))
    assert water._one_water(w, out) == 4
    assert np.allclose([q["level"] for q in out[:4]], [-2.1, -2.1, -2.1, 1.2], atol=.02)
    assert out[1]["dug"] and not any("level" in q for q in out[4:])
    for q in out:
        for k in ("level", "one", "dug"):
            q.pop(k, None)
    # Amsterdam, in cells of five metres: every canal guessed at another height, always too high, though all are one water
    row = [canal(-250 + 70 * i, -200, -190 + 70 * i, -180, kind="water") for i in range(6)] + [canal(-250, -170, 170, -150)]
    for q, h in zip(row, (-.9, -.35, -1.05, -.6, -1.0, -.5, -.95)):
        b = q["poly"].bounds
        ground[(x > b[0]) & (x < b[2]) & (z > b[1]) & (z < b[3])] = h
    w.data["native"] = [np.full(4, 5.0)] * 2
    assert water._one_water(w, row) == 7
    assert np.ptp([q["level"] for q in row]) < .1 and np.mean([q["level"] for q in row]) < -.9
    w.data["native"] = [np.full(4, 30.0)] * 2                  # a survey from orbit knows nothing of canals
    assert water._one_water(w, out) == 0 and not any("level" in q for q in out)


def test_a_river_between_locks_is_level_though_the_survey_only_guessed_it():
    """Ghent: no water seen anywhere, only guesses from quays and boats, and the Leie stood over a metre above itself."""
    g = Grid(512, 1024, 0, 0)
    x, z = np.broadcast_arrays(*g.centres())
    runs = np.abs(z) < 14
    rough = np.random.default_rng(5).uniform(0, 1.6, x.shape)
    ground = lambda bed: np.where(runs, bed + np.where(rough < .4, 0, rough), 2.0).astype(np.float32)
    def there(bed, seen=0.0):
        scan = SimpleNamespace(ground=ground(bed), measured=np.ones(x.shape, bool), water=np.full(x.shape, seen, np.float32))
        return water._held_unseen(SimpleNamespace(grids=[g], origin_elevation=0.0, data=dict(scans=[scan], native=[np.ones(4)])), 0, runs)
    mask, level = there(np.where(x < -262, -3.0, -.8))  # past a lock on the left it lies lower
    assert level == pytest.approx(-.8, abs=.05) and mask[runs & (x > -250)].all() and not mask[x < -262].any() and not mask[~runs].any()
    assert not there(-.01 * x)[0].any()                 # this one falls
    assert not there(-.8, seen=1.0)[0].any()            # and here the laser told where the water is: _held asks it


def test_nameless_water_between_two_pieces_of_a_river_is_the_river():
    river = lambda a, b: dict(poly=shapely.box(a, 0, b, 60), kind="river")
    reach, dock, lake = (dict(poly=shapely.box(*b), kind=k) for b, k in (((100, 0, 160, 60), "water"), ((20, 60, 50, 160), "water"), ((400, 0, 460, 60), "lake")))
    out = water._of_the_river([river(0, 100), river(160, 400), reach, dock, lake])
    assert [bool(q.get("reach")) for q in out] == [False, False, True, False, False] and out[2]["kind"] == "water"


def test_no_ditch_full_of_water_lies_behind_a_basins_stone():
    """The survey had the water of the basin by the Eiffel Tower a step beside the map's outline, and two metres of flagstones lay under water outside the kerb."""
    from types import SimpleNamespace
    g = Grid(64, 128)
    x, z = g.centres()
    pool = shapely.box(-10, -10, 10, 10)
    both, L = shapely.contains_xy(pool, x, z), np.full(x.shape, 1.3, np.float32)
    G = np.where(x > 14, 1.7, np.where(x > 11.5, .9, 1.35)).astype(np.float32)
    G[z > 40] = .5  # farther off a lawn lies as low as it likes
    H = water._edged(SimpleNamespace(data={"masoned": [pool]}), g, G, L, both)
    by = ~both & (shapely.distance(pool, shapely.points(x, z)) < 5)
    assert H[by].min() == pytest.approx(1.3 + water.BRIM) and H[by & (x > 14)].min() == pytest.approx(1.7) and np.array_equal(H[both], G[both]) and np.array_equal(H[z > 40], G[z > 40])


def test_a_sunken_pool_lies_at_its_own_face_and_not_at_its_walls_foot():
    """The lower basin of the Trocadero, three metres down between walls: cells at its edges had the wall in them, and the water stood two metres too high."""
    h = np.concatenate([np.full(70, 1.4), np.linspace(1.5, 5.6, 40)])
    assert water._flat(h) and not water._flat(np.linspace(0, 4, 80))


def test_a_nameless_pool_beside_a_basin_in_a_town_is_of_the_same_works():
    of = lambda x, side, cls="water", name=None: dict(poly=shapely.box(x, 0, x + side, side), cls=cls, kind="water", name=name, id="a")
    great, by, off, pond = of(0, 50, "basin"), of(55, 15), of(200, 15), of(-20, 15, "pond")
    water._waterworks([great, by, off, pond])
    assert water._masoned(by, town=True) and not water._masoned(off, town=True) and not water._masoned(pond, town=True)


def test_no_sheet_reaches_over_a_neighbours_stone(monkeypatch):
    """The canal before the Taj Mahal is told, with walls; the map's tank stands a step higher right behind it, and its sheet lay over the canal's last metres."""
    monkeypatch.setattr(water, "_wind", lambda w: (3.0, 0.0))
    monkeypatch.setattr(water, "_seen", lambda *a: None)
    monkeypatch.setattr(water, "_air", lambda *a: 1.0)
    g = Grid(64, 256)
    x, z = g.centres()
    canal, tank = shapely.box(-3, -40, 3, 14.2), shapely.box(-18, 14.3, 18, 50)
    has = [shapely.contains_xy(p, x, z) for p in (canal, tank)]
    of = lambda p, i, level, **k: dict(poly=p, kind="pond", cls="pond", name=None, id=i, level=level, runs=False, **k)
    w = SimpleNamespace(grids=[g] * 3, ground=[np.zeros_like(x)] * 3, data=dict(water=[of(canal, "told/a", -.97, stone=True), of(tank, "b", -.75)], masoned=[canal], water_wet=[has[0] | has[1], None, None],
                                                 water_level=[np.where(has[1], -.75, -.97).astype(np.float32), None, None], water_sea=[None] * 3, wet={}))
    kept = {}
    water.pack(w, SimpleNamespace(bin=lambda name, v, *a, **k: kept.update({name: v}) or name))
    P, T, B = kept["w_pos"], kept["w_idx"], kept["w_body"]
    sheets = [shapely.union_all([shapely.Polygon(P[t][:, [0, 2]]) for t in T.reshape(-1, 3) if B[t[0]] == i]) for i in (0, 1)]
    high, low = sorted(sheets, key=lambda p: -p.area)
    assert high.intersection(canal).area < .1 and low.intersection(canal).area > .97 * canal.area and high.contains(tank.buffer(-.5))


def test_a_brook_keeps_its_own_level_where_the_ring_outside_has_no_water_near():
    """The level that a brook leaves the near square with was that of the nearest water on the middle ring, though that be half a mile off and five hundred metres higher (the Grand Canyon)."""
    n = 80
    r, c = np.mgrid[:n, :n]
    wet, ground = abs(c - 40) < 3, np.where(abs(c - 40) < 3, .1 * r, .1 * r + 4).astype(np.float32)
    lev, _, _ = water._run(wet, ground, 1.0, np.full((n, n), np.nan))
    assert np.isfinite(lev[wet]).all() and abs(lev - ground)[wet].max() < 1.5
    lev, _, _ = water._run(wet, ground, 1.0, np.where(r < 40, .1 * r + .5, np.nan))  # what is known at one end is held there
    assert abs(np.median(lev[0][wet[0]]) - .5) < .3 and abs(lev - ground)[wet].max() < 1.6


def test_a_river_with_two_arms_runs_out_under_the_bridge_that_cuts_it_off():
    """Two arms come in over the rim, meet, and go on under a bridge where the piece ends. The lower arm's end at the rim was taken for the way out, and the water stood level from there, four metres up (Setenil)."""
    n = 160
    r, c = np.mgrid[:n, :n]
    arms, stem = (abs(r - 40) < 4), (abs(c - 80) < 4) & (r > 36) & (r < 130)
    wet = arms | stem
    bed = np.where(stem & (r > 43), -.05 * (r - 40), np.where(c < 80, .05, .02) * abs(c - 80))
    ground = np.where(wet, bed, bed + 5).astype(np.float32)
    lev, _, fz = water._run(wet, ground, 1.0)
    assert abs(lev - ground)[wet].max() < .8 and np.median(fz[60:120][stem[60:120]]) > 0
    # but a pit in the survey halfway along a river is not where it runs out
    river = abs(c - 80) < 4
    pit = np.where(river & (abs(r - 80) < 6), -6, .02 * r).astype(np.float32)
    assert np.median(water._run(river, pit, 1.0)[0][120:][river[120:]]) > 1.5
    assert water._bottom(river, pit, [], 1.0, -1.) is None


def test_no_sheet_of_water_hangs_out_over_the_slope_below_a_brook():
    """A sheet is laid four cells under its banks; below a brook that runs across a hillside there is no bank (blue ribbons in the Grand Canyon, up to six metres in the air)."""
    g = Grid(16, 32)
    x, z = g.centres()
    G = (.8 * x).astype(np.float32)  # the hillside climbs to the east
    level = np.full(G.shape, .8 * .5 + .3, np.float32)  # the brook runs along its middle
    w = SimpleNamespace(grids=[g], ground=[G], data={})
    hung = water._hung(w, 0, level)
    assert hung[x < -1].all() and not hung[x > 0].any()
    # but behind a quay, where the ground is dug away beside the wall, the sheet still reaches the wall
    w.data["embanked"] = [(np.array([[-4.0, -20], [-4, 20]]), None, None, True, False)]
    hung = water._hung(w, 0, level)
    assert not hung[abs(x + 4) < 3].any() and hung[x < -9].all()


def test_a_pool_in_a_square_stays_where_the_map_has_it():
    """A square is as level as the pool in it, and the water ran out over all of it (Chicago's Cityfront Plaza: from 330 m2 to 1,900, over the edge of its deck)."""
    pool = dict(poly=shapely.box(0, 0, 8, 41), kind="water", cls="water", id="a")
    assert water._keeps(pool, True) and not water._keeps(pool, False)  # out in the country the ground says how far a pond goes
    assert not water._keeps({**pool, "kind": "river"}, True) and not water._keeps({**pool, "poly": shapely.box(0, 0, 100, 100)}, True)
    assert water._keeps({**pool, "kind": "human_made"}, False)


def test_a_pool_on_a_roof_does_not_become_the_whole_house():
    """No laser meets the ground under a house, and that hole was taken for the pool's own: 78 m2 by Lombard Street became 5,400, and the streets sank to its floor."""
    r, c = np.mgrid[:200, :200]
    lab = np.where((abs(r - 90) < 4) & (abs(c - 90) < 7), 1, 0)
    lab[150:180, 20:180] = 2  # and a river, which does lie where the laser met nothing, a little beside the map's
    scan = SimpleNamespace(measured=~((abs(r - 100) < 25) & (abs(c - 100) < 30) | (r >= 146) & (r < 176) & (c >= 20) & (c < 180)))
    ground = np.zeros(lab.shape, np.float32)
    loose, _ = water._dark(scan, lab, ground, 1.0)
    held, _ = water._dark(scan, lab, ground, 1.0, None, [1])
    assert (loose == 1).sum() > 2000 and np.array_equal(held == 1, lab == 1)
    assert (held[147:150, 30:170] == 2).all() and not (held[177:180] == 2).any()


def test_a_notch_of_the_shore_below_the_sea_is_the_seas_and_a_polder_is_not():
    g = Grid(50, 100, 0, 0)
    x, z = np.meshgrid(np.arange(100) - 49.5, np.arange(100) - 49.5)
    sea, h = x < 0, np.where(x < 0, -3., 2.).astype(np.float32)
    notch, polder, dug = (abs(z) < 1) & (x > 0) & (x < 3), (z > 15) & (x > 0), (abs(z + 20) < 2) & (x > 0) & (x < 3)
    h[notch], h[polder], h[dug] = -1.2, -2, -1.2
    w = SimpleNamespace(grids=[g], ground=[h], data=dict(wet={0: sea.copy()}, water_sea=[sea.copy()], water_wet=[np.zeros_like(sea)], water_level=[np.where(sea, 0., np.nan)],
                                                         embanked=[(np.array([[0., 0, -25], [0, 0, -15]])[:, [0, 2]],)]))
    foot = dug & (x < 1)  # the wall's own cells, whose ground was dug to the bed
    water.lapped(w)
    assert w.data["wet"][0][foot].all()
    assert w.data["wet"][0][notch].all() and w.data["water_sea"][0][notch].all() and (w.data["water_level"][0][notch] == 0).all()
    assert not w.data["wet"][0][polder | dug & ~foot].any() and not w.data["wet"][0][(x > 3) & ~polder].any()
