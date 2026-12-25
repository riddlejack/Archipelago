"""Waterfalls and steep rivers, on ground made up for the purpose."""
import numpy as np
import shapely
from types import SimpleNamespace

from photocopy import falls, surface, water
from photocopy.raster import Grid


class Feature:
    def __init__(self, geom, **props):
        self.geom, self.props, self.name = geom, props, props.get("name")


class Place:
    """A plateau 40 m up that ends in a sheer step across the middle, with a stream running south over it."""

    def __init__(self, slope=False):
        self.grids = [Grid(128, 256, 0, 0), Grid(512, 128, 0, 0)]
        self.ground = []
        for g in self.grids:
            x, z = np.broadcast_arrays(*g.centres())
            step = np.clip((z + 30) / 60, 0, 1) if slope else (z > 0)
            self.ground.append((40 * (1 - step) - z * .01).astype(np.float32))
        line = Feature(shapely.LineString([(0, -120), (0, 120)]), id="s", **{"class": "river"})
        mark = Feature(shapely.Point(0, 0), id="p", name="Test Falls", **{"class": "waterfall"})
        self.data = dict(near=dict(water=[line, mark]), mid=dict(water=[]))
        self.receipt = []

    def note(self, *a):
        self.receipt.append(a)

    def height(self, x, z):
        return self.grids[0].sample(self.ground[0], np.atleast_1d(x), np.atleast_1d(z))


def test_a_stream_over_a_step_falls_from_brink_to_foot():
    w = Place()
    got = falls.find(w, [dict(poly=shapely.box(-6, -120, 6, 120), kind="river")])
    assert len(got) == 1 and got[0]["name"] == "Test Falls"
    f = got[0]
    assert 34 < f["high"] < 43 and 8 < f["wide"] < 14 and f["way"][1] > .95
    v = f["verts"].reshape(-1, 8)
    assert np.isfinite(v).all() and v[:, 5].max() > .9  # it leaves the rock
    # forty metres take a stone 2.9 seconds, and water no less
    assert 2.4 < np.median(v[v[:, 7] == 1, 4]) < 5
    assert f["tris"].max() < len(v)


def test_a_stream_that_dries_up_falls_only_in_its_wet_months():
    w = Place()
    w.data["near"]["water"][0].props["is_intermittent"] = True
    w.frame, w.origin_elevation, w.credits = SimpleNamespace(lat=37.72, lon=-119.64), 1210, {}
    w.when = SimpleNamespace(month=8)
    assert falls.find(w, []) == [] and w.receipt[-1][0] == "dry falls"
    w.when = SimpleNamespace(month=2)
    assert 0 < falls.find(w, [])[0]["flow"] < 1


def test_level_ground_has_no_falls():
    w = Place()
    w.ground = [np.zeros_like(a) for a in w.ground]
    assert falls.find(w, []) == []


def test_a_named_fall_smeared_to_a_slope_is_stood_up_again():
    w = Place(slope=True)
    falls.plunge(w)
    h = w.height(np.zeros(121), np.arange(-60, 61.0))
    assert -np.diff(h).min() > 3 and abs(h[0] - 40.6) < .5 and abs(h[-1] + .6) < .5
    assert w.receipt and w.receipt[0][1] == "inferred"


def test_a_brook_beside_a_river_keeps_its_own_height():
    wet, h = np.zeros((120, 80), bool), np.zeros((120, 80))
    y, x = np.mgrid[:120, :80]
    wet[:, 10:20] = True
    h[:] = (120 - y) * .02
    arm = (y > 58) & (y < 63) & (x >= 20) & (x < 75)
    wet |= arm
    h[arm] += (x[arm] - 20) * .4  # it comes down twenty metres on the way in
    lev, u, v = water._run(wet, h, 1.0)
    assert np.abs(lev - h)[wet].mean() < .6 and lev[60, 72] > 18 and lev[5, 15] < 4
    assert np.isfinite(u[wet]).all() and np.isfinite(v[wet]).all()


def test_streams_beside_each_other_fall_in_step():
    w = Place()
    g = w.grids[0]
    x, z = np.broadcast_arrays(*g.centres())
    w.ground[0] = np.where((x > 0) & (z > 0) & (z < 4), 22, w.ground[0]).astype(np.float32)  # a ledge under half of it
    f = falls.find(w, [dict(poly=shapely.box(-9, -120, 9, 120), kind="river")])[0]
    v = f["verts"].reshape(-1, 8)
    rows = int((v[:, 7] == 1).nonzero()[0][0]) + 1
    v = v.reshape(-1, rows, 8)
    assert (np.diff(v[..., 4], axis=1) >= 0).all()
    late = [np.interp(-12, -q[:, 1], q[:, 4]) for q in v]
    assert np.abs(np.diff(late)).max() < .12


def test_water_stands_clear_of_rock_grown_through_it():
    cols, rows = 9, 12
    V = np.zeros((cols, rows, 8))
    V[..., 0] = np.linspace(-6, 6, cols)[:, None]
    V[..., 1] = np.linspace(40, 0, rows)[None]
    V[..., 7] = np.linspace(0, 1, rows)[None]
    rock = np.array([[x, y, 3.0 if y < 25 else -1.0] for x in np.arange(-8, 8, .5) for y in np.arange(0, 42, .5)])
    out = falls.stand_clear(V.reshape(-1, 8), (0, 1), rock).reshape(cols, rows, 8)
    assert np.abs(out[:, 0] - V[:, 0]).max() < .02  # it lies on the brink
    assert (out[:, -3:, 2] > 2.8).all() and (out[:, 1:3, 2] < 1).all()


def test_the_brink_is_one_smooth_line_and_time_runs_from_it():
    """A survey steps from cell to cell along a brink; water does not. And what is just over it has not been falling for long."""
    w = Place()
    x, z = np.broadcast_arrays(*w.grids[0].centres())
    ragged = np.where(np.floor(x / 2) % 2 > 0, 2.0, -1.0)
    w.ground[0] = (40 * (z <= ragged) - z * .01).astype(np.float32)
    f = falls.find(w, [dict(poly=shapely.box(-6, -120, 6, 120), kind="river")])[0]
    v = f["verts"]
    q = v.reshape(-1, int(np.argmax(v[1:, 7] == 0)) + 1, 8)
    wet = q[:, 0, 6] > 0
    brink = q[:, 0, 2]
    assert np.abs(np.diff(brink[wet])).max() < .6
    lip = np.array([np.interp(.5, v[5:9, 1].max() - v[5:9, 1], v[5:9, 2]) for v in q[wet]])
    assert np.abs(np.diff(lip, 2)).max() < .2 and np.ptp(q[wet, 3, 1][1:-1]) < .2  # and all of it bends over in one line, at one height,
    assert q[0, 3, 1] < q[4, 3, 1] - .3  # and is shallower at its banks
    assert q[wet, 0, 4].max() < .15 and (np.diff(q[..., 4], axis=1) >= 0).all()
    assert (np.diff(q[wet][:, :, 7], axis=1) > 0).all() and q[0, 1, 7] < 1 / (q.shape[1] - 1)  # finer where it bends


def test_nothing_stands_in_a_fall_or_in_its_blast():
    w = Place()
    w.data["falls"] = falls.find(w, [dict(poly=shapely.box(-6, -120, 6, 120), kind="river")])
    f = w.data["falls"][0]
    x, z = np.array([f["foot"][0], f["foot"][0] + 60, f["foot"][0]]), np.array([f["foot"][2], f["foot"][2], f["foot"][2] + 80])
    assert falls.struck(w, x, z, np.full(3, 2.0)).tolist() == [True, False, False]
    k = np.full((2 * w.grids[0].n,) * 2, surface.GRASS, np.uint8)
    b = falls.scoured(w, 0, k)
    at = lambda dx: b[tuple(int((v + w.grids[0].half) * 2) for v in (f["foot"][2], f["foot"][0] + dx))]
    assert at(0) == surface.BED and at(60) == surface.GRASS and (k == surface.GRASS).all()
    f["great"], h = 200.0, w.ground[0].copy()
    w.ground[0] = np.full_like(h, f["foot"][1] + 1)
    b = falls.scoured(w, 0, k)
    assert at(1.2 * f["high"]) == surface.BED  # no lawn on an island where it rains all year
    del f["great"]
    w.ground[0] = h
    w.data["falls"] = []
    assert not falls.struck(w, x, z, np.full(3, 2.0)).any()


def test_a_fall_is_where_the_water_is_not_only_where_the_line_runs():
    """The map's line keeps to one side of a brink 20 m broad; beside it the rock stands 3 m higher."""
    w = Place()
    w._running = None
    for h, g in zip(w.ground, w.grids):
        x, z = g.centres()
        x, z = np.broadcast_arrays(x, z)
        h[(x > 7) & (z < 0)] += 3
    river = [dict(poly=shapely.box(-14, -120, 14, 120), kind="river")]
    f = falls.find(w, river)[0]
    v = f["verts"].reshape(-1, 8)
    assert f["wide"] > 20 and f["foot"][0] < -2 and v[v[:, 6] > 0, 0].max() < 9


def test_a_river_is_fullest_when_the_snow_melts():
    from datetime import datetime
    place = lambda m: SimpleNamespace(when=datetime(2025, m, 20), frame=SimpleNamespace(lat=37.73, lon=-119.55), origin_elevation=1500.0, ground=[np.full((4, 4), 700.0)], credits={})
    got = [falls._season(place(m), 0.0) for m in range(1, 13)]
    assert int(np.argmax(got)) in (3, 4, 5) and got[4] > 1.3 and got[8] < .9 and falls._season(SimpleNamespace(when=None), 0.0) == 1


def test_a_horseshoe_is_followed_along_its_brink():
    w = Place()
    river = Feature(shapely.box(-110, -120, 110, 124), id="r", subtype="river", **{"class": "river"})
    w.data["near"]["water"].append(river)
    for i, g in enumerate(w.grids):
        x, z = np.broadcast_arrays(*g.centres())
        out = np.hypot(x, z - 60) - 80  # metres outside a bowl that opens to the south
        out = np.where(z > 60, np.abs(x) - 80, out)
        w.ground[i] = (45 * np.clip(out / 30 + .5, 0, 1)).astype(np.float32)  # and spray hid its foot: the survey draws an even slope there
    falls.plunge(w)
    brink = [b for b in w.data["great"] if b["ring"] == 0]
    assert len(brink) == 1 and 330 < brink[0]["long"] < 460 and brink[0]["high"] > 35  # a half circle and two straight sides
    got = [f for f in falls.find(w, [dict(poly=river.geom, kind="river")]) if f["ring"] == 0]
    assert 5 < len(got) < 16 and all(f["name"] == "Test Falls" and f["high"] > 30 for f in got)
    assert abs(sum(f["wide"] for f in got) / brink[0]["long"] - 1) < .1
    for a, b in zip(got, got[1:]):  # each piece takes up where the last left off
        p, q = (f["verts"].reshape(-1, 8)[f["verts"].reshape(-1, 8)[:, 7] == 0] for f in (a, b))
        assert np.hypot(*(p[0, [0, 2]] - q[-1, [0, 2]])) < 14 and abs(p[0, 3] - q[-1, 3]) < 4


def test_a_brink_the_map_draws_makes_a_fall_where_the_survey_has_a_slope():
    """Iguazu: thirty metre squares laid the gorge down as a slope four hundred metres long, and nothing fell in it."""
    w = Place()
    above, below = shapely.box(-120, -500, 120, 0), shapely.box(-60, 0, 60, 500)
    brink = shapely.LineString([(60, 0), (-60, 0)])  # what is low lies to the right as one walks along it
    w.data["near"]["water"] = [Feature(above, id="up", subtype="water", **{"class": "water"}), Feature(below, id="low", subtype="river", **{"class": "river"}),
                               Feature(brink, id="cliff", **{"class": "waterfall"}), Feature(shapely.Point(0, 0), id="p", name="Test Falls", **{"class": "waterfall"})]
    for i, g in enumerate(w.grids):
        x, z = np.broadcast_arrays(*g.centres())
        w.ground[i] = np.where(z < 0, 2.0, 2 - 40 * np.clip(z / 400, 0, 1)).astype(np.float32)
    assert not falls._great(w)
    falls.plunge(w)
    (b,) = w.data["great"]
    assert 100 < b["long"] < 125 and 36 < b["high"] < 42
    assert (falls._right(b["line"])[:, 1] > .9).all()  # the water goes over to the south
    assert w.height(0, 30)[0] < -34 and w.height(0, -10)[0] > 1.5 and w.height(100, 30)[0] > -5  # the gorge is cut to the pool's level up to the brink, and its banks are left
    assert any("map draws it" in r[-1] for r in w.receipt)
    # and the water above it is a river, whatever little the map says of it
    kinds = {q["id"]: q["kind"] for q in bodies(w)}
    assert kinds == {"up": "river", "low": "river"}


def bodies(w):
    w.grids, w.ground, w.origin_elevation = w.grids + [Grid(512, 64, 0, 0)], w.ground + [w.ground[1][::2, ::2]], 100.0
    return water._bodies(w)[0]


def test_a_cliff_with_no_water_over_it_is_no_great_fall():
    w = Place()
    w.data["near"]["water"] = [Feature(shapely.box(-60, 0, 60, 500), id="low", subtype="river", **{"class": "river"}), Feature(shapely.box(300, -500, 400, 0), id="up", subtype="water", **{"class": "water"}),
                               Feature(shapely.LineString([(60, 0), (-60, 0)]), id="cliff", **{"class": "waterfall"})]
    assert not falls._mapped(w)


def test_the_steep_bank_of_a_river_is_no_great_fall():
    """A coarse survey lets a gorge's wall hang out over the river the map draws below it."""
    w = Place()
    w.data["near"]["water"].append(Feature(shapely.box(-18, -120, 18, 124), id="r", subtype="river", **{"class": "river"}))
    for i, g in enumerate(w.grids):
        x, z = np.broadcast_arrays(*g.centres())
        w.ground[i] = (1.4 * np.clip(x + 6, 0, None)).astype(np.float32)
    falls.plunge(w)
    assert not w.data["great"]


def test_a_river_does_not_climb_to_its_own_fall():
    """The map's line strays onto the bank and comes down again."""
    w = Place()
    for i, g in enumerate(w.grids):
        x, z = np.broadcast_arrays(*g.centres())
        w.ground[i] = (30 * np.clip((x - 10) / 8, 0, 1)).astype(np.float32)
    down = [(shapely.LineString([(0, -120), (0, -40), (30, -20), (30, 20), (0, 40), (0, 120)]), "river")]
    assert not falls._drops(w, down, [])
    assert falls._drops(w, [(shapely.LineString([(30, -120), (30, 20), (0, 40), (0, 120)]), "river")], [])


def test_rapids_among_boulders_are_no_great_fall():
    w = Place()
    w.data["near"]["water"].append(Feature(shapely.box(-14, -120, 14, 124), id="r", subtype="river", **{"class": "river"}))
    for i, g in enumerate(w.grids):
        x, z = np.broadcast_arrays(*g.centres())
        w.ground[i] = (12 * (np.sin(x / 2.6) * np.sin(z / 2.6) > .3) * (np.abs(z) < 60)).astype(np.float32)
    falls.plunge(w)
    assert not w.data["great"]


def test_every_strip_is_as_old_where_it_goes_over():
    s, rows = np.linspace(0, 20, 21), 21
    V = np.zeros((9, rows, 8), np.float32)
    lip = np.array([3, 3, 4, 4, 5, 5, 6, 6, 6])  # metres that each runs level first
    for i, at in enumerate(lip):
        V[i, :, 0], V[i, :, 2], V[i, :, 1], V[i, :, 4] = s, i, 40 - 3 * np.maximum(s - at, 0), s / 4
    t = falls._from_the_brink(V, np.ones(9, bool), .5)
    over = t[np.arange(9), lip]
    assert np.abs(over - falls.OVER).max() < .12 and (np.diff(t, axis=1) > 0).all()
    assert np.allclose(np.diff(t[:, -5:], axis=1), .25)  # and falls as fast as before


def test_a_short_stream_on_a_dry_hillside_has_no_fall(monkeypatch):
    """Vernazza had a white fall over its harbour in July, for the map draws a stream there."""
    w = Place()
    line, _ = w.data["near"]["water"]
    line.props["class"], w.data["near"]["water"] = "stream", [line]
    for wet, many in ((0., 0), (.8, 1)):
        monkeypatch.setattr(falls, "_running", lambda w, wet=wet: wet)
        assert len(falls.find(w, [])) == many
    monkeypatch.setattr(falls, "_running", lambda w: 0.)
    w.data["near"]["water"].append(Feature(shapely.LineString([(0, -510), (0, -120)]), id="t", **{"class": "stream"}))  # it comes from beyond the map
    assert len(falls.find(w, [])) == 1


def test_a_great_fall_has_no_folds():
    rows, reach = 40, np.full(30, 6.0)
    reach[12], reach[-1] = 24, 2  # one strip lands on a block far out, and the last hangs back over a hollow
    V = np.zeros((30, rows, 8), np.float32)
    V[..., 0] = np.arange(30)[:, None] * 1.4
    V[..., 1] = -np.linspace(0, 50, rows)
    V[..., 2] = reach[:, None] * np.linspace(0, 1, rows)
    V[..., 4] = np.linspace(0, 5, rows)
    V[-1, :, 4] *= .85
    one = dict(verts=V.reshape(-1, 8), rows=rows, way=[0, 1])
    falls._even(one)
    foot, when = one["verts"].reshape(30, rows, 8)[:, -1, 2], one["verts"].reshape(30, rows, 8)[:, -1, 4]
    assert np.abs(np.diff(when)).max() < 0.05
    assert np.abs(np.diff(foot)).max() < 1 and foot.min() > 5 and foot.max() < 9
    assert np.allclose(one["verts"].reshape(30, rows, 8)[:, 0, :3], V[:, 0, :3])  # the brink stays where it is


def test_a_great_fall_is_joined_again_after_it_was_moved_clear_of_the_rock():
    def piece(x0, out):
        V = np.zeros((20, 40, 8), np.float32)
        V[..., 0] = x0 + np.arange(20)[::-1, None] * 1.4
        V[..., 1] = -np.linspace(0, 50, 40)
        V[..., 2] = out * np.linspace(0, 1, 40)
        return dict(verts=V.reshape(-1, 8), rows=40, way=[0, 1], great=400)

    small = dict(piece(200, 3), great=None)
    over = [piece(0, 4), piece(26.6, 7), small]
    a, b, c = falls.whole(over, [f["verts"] for f in over])
    assert np.abs(a.reshape(20, 40, 8)[0, :, :3] - b.reshape(20, 40, 8)[-1, :, :3]).max() < .01
    assert np.array_equal(c, small["verts"])


def test_two_pieces_of_a_great_fall_meet_at_their_seam():
    def piece(x0, out, rows):
        V = np.zeros((9, rows, 8), np.float32)
        V[..., 0] = x0 + np.arange(9)[::-1, None] * 4  # the first strip lies farthest along the brink
        V[..., 1] = -np.linspace(0, 50, rows)
        V[..., 2] = out * np.linspace(0, 1, rows)
        return dict(verts=V.reshape(-1, 8), rows=rows)

    one, other = piece(0, 6, 40), piece(32, 2, 44)
    falls._close(one, other)
    A, B = one["verts"].reshape(9, 40, 8), other["verts"].reshape(9, 44, 8)
    assert np.abs(A[0, -1, :3] - B[-1, -1, :3]).max() < 0.01 and abs(A[0, -1, 2] - 4) < 0.01
    assert abs(A[-1, -1, 2] - 6) < 0.01 and abs(B[0, -1, 2] - 2) < 0.01  # what lies farther off stays


def test_the_rock_comes_out_to_where_the_water_goes_over():
    w = Place()
    x, z = np.broadcast_arrays(*w.grids[0].centres())
    w.data["falls"] = falls.find(w, [dict(poly=shapely.box(-6, -120, 6, 120), kind="river")])
    f, lies = next(falls.brinks(w))
    brow = lambda: [float(np.max(np.where(h > 38, z[:, 0], -99))) for h in w.ground[0].T[np.abs(x[0]) < 4]]
    w.ground[0][(np.abs(x) < 2) & (z > -3)] = 0  # a notch three metres deep, which the survey sees where the spray hides the edge
    before = brow()
    falls.sill(w)
    assert min(before) < -2 and min(brow()) > -1  # it is filled up to the line
    short, high, past = lies(x, z)
    under = (np.abs(x) < 4) & (short > 0) & (short < 4)
    assert (w.ground[0][under] < high[under] + .3).all()  # and stands nowhere above the water
    # so do the cliffs, whose brows are rounded off; what lies lower down the face, or far from the fall, stays
    p = np.array([[0, high[128, 128] - 1.5, -1.0], [0, 20, -1.0], [60, 38, -1.0]])
    q = falls.lipped(w, p)
    assert abs(q[0, 1] - high[128, 128]) < .2 and (q[1:] == p[1:]).all()


def test_a_narrow_stream_far_off_lies_level_across_or_not_at_all():
    def stream(up):
        V = np.zeros((4, 20, 8), np.float32)
        V[..., 0] = np.arange(4)[:, None] * 1.2
        V[..., 2] = np.linspace(0, 60, 20)
        V[..., 1] = np.linspace(50, 0, 20) + up * np.sin(np.linspace(0, 12, 20)) + np.arange(4)[:, None] * 4  # the hill falls away to one side
        return {"verts": V.reshape(-1, 8), "rows": 20, "high": 50.0}

    f = stream(0)
    assert falls._gully(f)
    y = f["verts"].reshape(4, 20, 8)[..., 1]
    assert np.ptp(y, 0).max() < 1e-3 and (np.diff(y, axis=1) <= 0).all() and 1.1 < f["run"] < 1.3
    assert not falls._gully(stream(12))  # its line on the map climbs over the ribs beside the gully


def test_the_river_goes_on_to_the_line_it_falls_over_by():
    from photocopy import water
    w = Place()
    g = w.grids[0]
    x, z = np.broadcast_arrays(*g.centres())
    w.data["falls"] = falls.find(w, [dict(poly=shapely.box(-6, -120, 6, 120), kind="river")])
    f, lies = next(falls.brinks(w))
    short, high, past = lies(x, z)
    top = float(high[np.argmin(np.hypot(x, short - 9).ravel()) // g.n, np.argmin(np.hypot(x, short - 9).ravel()) % g.n])
    wet = (np.abs(x) < 6) & (short > 8) & (short < 90)  # the map's river ends eight metres before its fall
    lev, none = np.where(wet, top + .4, 0).astype(np.float32), np.zeros_like(wet)
    more, lev, runs, _, _, G = water._to_brink(g, lies, wet, lev, wet, lev * 0, lev * 0 + 1, w.ground[0], none)
    new = more & ~wet
    assert new[(short > 1) & (short < 7) & (np.abs(x) < 3)].all() and not more[short < 0].any() and not new[np.abs(x) > 12].any()
    assert (runs == more).all() and np.abs(lev[new] - top).max() < 1 and (G[new] < lev[new] - .2).all()


def test_a_low_broad_fall_goes_over_in_strands():
    """Kirkjufellsfoss, nine metres high and thirteen broad, was one even sheet; it has three strands."""
    c = np.linspace(-6.6, 6.6, 23)
    S = falls._strands(c, np.ones(23, bool), 9.0, 10)
    assert S.shape == (23, 10) and S.min() == 0 and S.max() == 1
    thin = S[:, 0] < .3
    assert 2 <= np.sum(thin[1:] & ~thin[:-1]) + thin[0] <= 3 and thin.mean() < .35
    assert (S[:, -1] >= S[:, 0]).all()  # they close toward the pool
