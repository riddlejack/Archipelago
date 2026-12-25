"""What is in the picture from a spot, and the few steps to one side."""

from types import SimpleNamespace

import numpy as np

from photocopy import frame, surface
from photocopy.raster import Grid


def _world(house=False, road=0.0, peak=0.0):
    """A plain with a wall of hills four hundred metres to the north; perhaps a house twelve metres off, a road before one's feet, one far peak."""
    g = Grid(500.0, 1000, 0, 0)
    x, z = g.centres()
    ground = np.where(z < -400, 90.0, 0).astype(np.float32)
    top = ground.copy()
    if house:
        top[(np.abs(x - 8) < 8) & (np.abs(z + 14) < 5)] = 7
    k = np.full(x.shape, surface.SOIL, np.uint8)
    k[(z < 4) & (z > -road)] = surface.ASPHALT

    def height(X, Z, what="ground"):
        X, Z = np.atleast_1d(np.asarray(X, float)), np.atleast_1d(np.asarray(Z, float))
        out = np.where(Z < -400, 90.0, 0.0)
        on = g.contains(X, Z, 1)
        out[on] = g.sample(top if what == "top" else ground, X[on], Z[on])
        if peak:
            out = np.where(Z < -4000, np.maximum(1350 - np.abs(X) * 1.6, 600), out)
        return out
    return SimpleNamespace(grids=[g], height=height, data=dict(classes=[k]))


V = dict(name="North", x=0.0, z=0.0, y=1.65, yaw=0.0, pitch=2.0)
OPEN = lambda w: lambda X, Z: w.height(X, Z, "top") < .5


def test_the_shares_make_a_whole_picture():
    w = _world(house=True, road=30)
    s = frame.Look(w, (0, 1.65, 0), 0).seen(0, 2)
    assert s.near > .1 and s.floor > .1 and s.sky > .1
    assert .85 < s.near + s.floor + s.sky + s.far < 1.02  # (the bare earth beyond the road is none of these)


def test_one_steps_out_from_behind_the_house_next_door():
    w = _world(house=True)
    v, left = frame.better(w, V, OPEN(w))
    was, now = (frame.Look(w, (q["x"], q["y"], q["z"]), q["yaw"]).seen(q["yaw"], q["pitch"], q.get("lens", 48)) for q in (V, v))
    assert np.hypot(v["x"], v["z"]) > 5 and now.near < .06 < .1 < was.near and left < was.cost
    assert abs((v["yaw"] + 180) % 360 - 180) < 8  # still at the hills


def test_the_road_goes_out_of_the_picture():
    w = _world(road=40)
    v, _ = frame.better(w, V, OPEN(w))
    floor = lambda q: frame.Look(w, (q["x"], q["y"], q["z"]), q["yaw"]).seen(q["yaw"], q["pitch"], q.get("lens", 48)).floor
    assert floor(v) < .6 * floor(V)


def test_a_peak_known_by_its_shape_is_brought_nearer_and_a_good_view_is_left_alone():
    v, _ = frame.better(_world(peak=1), dict(V, pitch=5.0), None)
    assert v.get("lens", 48) < 48
    w = _world()
    good = dict(V, z=-330.0, pitch=16.0)
    assert frame.better(w, good, OPEN(w))[0] is good


def test_one_goes_up_to_the_railing():
    w = _world()
    g, (x, z) = w.grids[0], w.grids[0].centres()
    ground = np.where(z < -400, 90.0, np.where(z < -9, -12.0, 0.0)).astype(np.float32)  # a terrace that ends nine metres ahead, twelve over the valley
    w.height = lambda X, Z, what="ground": g.sample(ground, np.clip(np.atleast_1d(np.asarray(X, float)), -499, 499), np.clip(np.atleast_1d(np.asarray(Z, float)), -499, 499))
    v = frame.forward(w, V)
    assert -9 < v["z"] < -7 and abs(v["x"]) < 1 and v["yaw"] == V["yaw"]
    assert frame.forward(w, v) == v  # and there one is
    assert frame.forward(_world(), V) == V  # nothing falls away on a plain


def test_no_spire_is_cut_off():
    v = frame.whole(V, np.array([0, 70.0, -80.0]))
    up = np.degrees(np.arctan2(70 - 1.65, 80))
    assert up < v["pitch"] + .46 * v.get("lens", 48) and v["pitch"] - v.get("lens", 48) / 2 < 0  # its tip and its foot
    assert frame.whole(V, np.array([0, 20.0, -80.0])) == V


def test_a_castle_across_the_park_comes_nearer():
    v = frame.whole(dict(V, pitch=3.0), np.array([0, 60.0, -330.0]), tall=7.0, wide=18.0)
    up = np.degrees(np.arctan2(60 - 1.65, 330))
    assert v["lens"] == 22 and up < v["pitch"] + 11 and up - 7 > v["pitch"] - 11
    assert "lens" not in frame.whole(V, np.array([0, 20.0, -50.0]), tall=21.0, wide=60.0)


def test_who_photographs_a_town_leans_on_the_railing():
    w = _world()
    w.data["embanked"] = [([(-30.0, -4.0), (30.0, -4.0)], [0, 0], [-9, -9], True, False)]
    x, z = frame._lean(w, 0.0, -1.0, 0)
    assert abs(x) < .01 and abs(z + 3.6) < .01
    assert frame._lean(w, 0.0, -1.0, 90) == (0.0, -1.0)  # (it runs beside)
    assert frame._lean(w, 0.0, 2.0, 0) == (0.0, 2.0)  # (too far to belong to this view)


def test_no_guessed_tree_stands_before_a_cathedrals_doors():
    import shapely
    from types import SimpleNamespace as NS
    from photocopy import build
    tree = lambda x, z: [x, 0.0, z, 8.0, 2.0, *[0.0] * 7]
    front, aside, behind, mapped = tree(1, -60), tree(40, -60), tree(1, -130), tree(-4, -50)
    f = NS(props={"class": "tree"}, geom=shapely.Point(-4, -50))
    w = NS(look=None, data=dict(views=[dict(x=0.0, z=0.0, y=1.65, yaw=0.0)], beheld={(0.0, 0.0): (np.array([0, 90.0, -100.0]), 40.0, 50.0)}, scans=[None], near={"land": [f]}, trees=np.array([front, aside, behind, mapped], np.float32)))
    build._part(w)
    assert w.data["trees"][:, [0, 2]].tolist() == [[40, -60], [1, -130], [-4, -50]]


def test_a_plain_house_across_a_third_of_the_picture_counts_against_it():
    """Before Cologne's cathedral stood a gray office block."""
    from types import SimpleNamespace as NS
    look = frame.Look.__new__(frame.Look)
    look.f, n = NS(az=np.arange(-57, 58, 3.0)), 39
    look.i, look.lo = np.arange(n), np.full(n, -2.0)
    look.d, look.hi, look.stands = np.full(n, 60.0), np.full(n, 25.0), look.f.az < -15
    inside = np.abs(look.f.az) < 36
    assert .2 < look._dull(0, inside, 5, 48) < .4
    assert look._dull(-40, np.abs(look.f.az + 40) < 36, 5, 48) == 0, "but what one looks at may be as broad as it likes"
    look.hi = np.full(n, 6.0)
    assert look._dull(0, inside, 5, 48) == 0, "and a low one hides nothing"


def test_a_garden_wall_or_a_beached_boat_close_by_counts():
    w = _world()
    line = np.column_stack([np.linspace(-9, 9, 13), np.full(13, -4.0)])
    w._fences = [dict(sort="concrete", line=line, foot=np.zeros(13), top=np.full(13, 1.9), high=1.9)]
    look = frame.Look(w, (0, 1.65, 0), 0)
    s = look.seen(0, 2)
    assert s.near > .35 and s.near + s.floor + s.sky + s.far < 1.02
    assert not look.sees(np.array([[0, 1.0, -40.0]]), .4)[0] and look.sees(np.array([[0, 60.0, -300.0]]), .4)[0]
    v, left = frame.better(w, V, OPEN(w))
    assert np.hypot(v["x"], v["z"]) > 3 and left < s.cost
    w._fences = []
    w.data["boats"] = [dict(at=(0.5, 0.0, -4.0), way=(1.0, 0.0), long=5.0, ashore=True), dict(at=(0.5, 0.0, -9.0), way=(1.0, 0.0), long=5.0, ashore=False)]
    assert .15 < frame.Look(w, (0, 1.65, 0), 0).seen(0, 2).near < .5


def test_one_looks_over_a_wire_fence_and_not_through_it():
    w = _world()
    fence = lambda sort, z, high: dict(sort=sort, line=np.array([[-20.0, z], [20.0, z]]), foot=np.zeros(2), top=np.full(2, high), high=high)
    w._fences = [fence("wire", -4.0, 1.2)]
    v = frame.over_the_fence(w, V)
    assert -3.65 < v["z"] < -3.3 and v["x"] == 0 and v["y"] == V["y"]
    for other in (fence("boards", -4.0, 1.8), fence("concrete", -4.0, 1.1), fence("wire", -14.0, 1.2), fence("wire", 3.0, 1.2)):  # too high to see over, a wall, too far off, behind one
        w._fences = [other]
        assert frame.over_the_fence(w, V) == V


def test_no_lamp_post_stands_before_what_one_came_for():
    w, free = _world(), lambda x, z: np.ones(len(x), bool)
    post = lambda *p: np.array(p, float).reshape(-1, 2)
    v = frame.past_the_post(w, V, post((.5, -9.0)), free)
    assert -1.8 < v["x"] < -1.3 and v["z"] == V["z"], "two metres past it, on the side that is nearer"
    assert frame.past_the_post(w, V, post((.5, -9.0)), lambda x, z: x > 0)["x"] > 2.4  # there is a wall on that side
    for q in (post(), post((4.0, -9.0)), post((0.0, -40.0)), post((0.0, 6.0))):  # none, one at the edge, one far off, one behind
        assert frame.past_the_post(w, V, q, free) == V
    assert frame.past_the_post(w, V, post(*[(x, -9.0) for x in range(-9, 10, 2)]), free) == V  # a row of them right across


def test_from_a_rim_one_looks_down_into_the_canyon():
    g = Grid(500.0, 1000, 0, 0)

    def canyon(X, Z, what="ground"):
        X, Z = np.atleast_1d(np.asarray(X, float)), np.atleast_1d(np.asarray(Z, float))
        floor = np.where((Z < -4) & (Z > -2500), np.maximum((Z + 4) * 1.2, -160), 0)
        return np.where((X > 3) & (Z > -60), 0, floor)  # and a shelf of the rim to the right
    w = SimpleNamespace(grids=[g], height=canyon, data=dict(classes=[np.full((1000, 1000), surface.SOIL, np.uint8)]))
    v = frame.over_the_brink(w, V)
    assert -14 <= v["pitch"] < -8 and v["yaw"] > 340  # turned a little away from the shelf
    sky = frame.Look(w, (0, 1.65, 0), v["yaw"]).seen(v["yaw"], v["pitch"]).sky
    assert .18 < sky < .35
    assert frame.over_the_brink(w, V, turn=False)["yaw"] == V["yaw"]
    assert frame.over_the_brink(_world(), V) == V  # a plain with hills behind it


def test_a_valley_under_half_a_picture_of_sky_is_looked_down_at():
    g = Grid(500.0, 1000, 0, 0)

    def slope(X, Z, what="ground"):  # one stands on a hillside over a wide valley
        X, Z = np.atleast_1d(np.asarray(X, float)), np.atleast_1d(np.asarray(Z, float))
        return np.where(Z < -2, np.maximum((Z + 2) * 1.4, -70), 0.0)
    w = SimpleNamespace(grids=[g], height=slope, data=dict(classes=[np.full((1000, 1000), surface.SOIL, np.uint8)]))
    v = frame.less_sky(w, V)
    share = lambda v: frame.Look(w, (0, 1.65, 0), 0).seen(0, v["pitch"]).sky
    assert v["pitch"] < V["pitch"] - 4 and share(v) < .36 < share(V)
    assert frame.less_sky(_world(), V) == V  # on a plain there is only the ground at one's feet to see


def test_under_great_towers_one_looks_up_at_them():
    peaks = [dict(name=n, x=1500 * np.sin(np.radians(a)), z=-1500 * np.cos(np.radians(a)), y=1500 * np.tan(np.radians(up))) for n, a, up in (("South", -4, 33), ("Middle", 8, 36), ("North", 24, 39), ("Low", -35, 14))]
    w = _world()
    w.data["peaks"] = peaks
    v = frame.to_the_tops(w, V)
    lens = v["lens"]
    assert 9 < (v["yaw"] - V["yaw"]) % 360 < 11 and v["pitch"] + lens / 2 > 41 and lens > 48  # all three, with a little sky over the highest
    w.data["peaks"] = peaks[3:]
    assert frame.to_the_tops(w, V) == V


def test_one_steps_up_to_the_parapet_over_a_deep_drop():
    w = _world()
    w._fences = []
    w.data["embanked"] = [(np.array([[-20.0, -4.0], [20.0, -4.0]]), np.full(2, 0.0), np.full(2, -9.0), False, False)]
    assert -3.4 < frame.over_the_fence(w, V)["z"] < -2.9
    w.data["embanked"] = [(np.array([[-20.0, -4.0], [20.0, -4.0]]), np.full(2, 0.0), np.full(2, -.8), False, False)]  # a kerb has none
    assert frame.over_the_fence(w, V) == V


def test_the_wall_one_stands_beside_goes_out_of_the_picture():
    w = _world()
    g = w.grids[0]
    x, z = g.centres()
    top = np.where((x > 4) & (x < 14) & (z > -8) & (z < 6), 9.0, 0).astype(np.float32)
    ground = w.height

    def height(X, Z, what="ground"):
        out = ground(X, Z)
        return out if what != "top" else np.maximum(out, np.where(g.contains(X, Z, 1), g.sample(top, np.atleast_1d(X), np.atleast_1d(Z)), 0))
    w.height = height
    v = dict(V, lens=40.0)
    now = frame.off_the_wall(w, v)
    assert 345 < now["yaw"] < 359 and now["x"] == v["x"]
    assert frame.off_the_wall(w, dict(v, yaw=60.0))["yaw"] == 60.0  # it is what one looks at, and no edge
