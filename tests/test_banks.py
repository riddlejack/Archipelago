"""A bank that a river is cutting is bare earth, and the edge of the plain above it is no hedge."""

from types import SimpleNamespace as N

import numpy as np

from photocopy import cliffs, plants, surface
from photocopy.raster import Grid


def _river():
    g = Grid(128.0, 256)
    x = np.arange(256.0)[None].repeat(256, 0)
    # water, a slope of nine metres with a lip of two at its top, and a plain
    h = np.interp(x, [0, 100, 114, 115, 255], [0, 0, 7, 9, 9]).astype(np.float32)
    wet = x < 98
    air = np.full((512, 512, 3), .5, np.float32)
    air[:, 196:232] = .75
    air[200:300, 196:232] = (.35, .55, .3)  # here it has grown over
    return g, h, wet, air


def test_what_is_bare_and_what_has_grown_over():
    g, h, wet, air = _river()
    w = N(grids=[g], ground=[h], data=dict(bank={0: ~wet}, wet={0: wet}, aerial=air))
    m = cliffs.raw(w)
    assert m[20:90, 103:113].mean() > .9
    assert m[110:140, 103:111].mean() < .1
    assert not m[:, 125:].any() and not (m & wet).any()
    w.data["bank"] = {0: np.zeros_like(wet)}
    assert cliffs.raw(w) is None


def test_what_lies_on_a_wall_of_rock_by_the_sea_no_water_is_eating():
    """Kilkee's turf between the cliff and the road was a slope of bare mud."""
    g, h, wet, air = _river()
    face = np.zeros_like(wet)
    face[:, 98:102] = True
    data = dict(bank={0: ~wet}, wet={0: wet}, aerial=air)
    assert cliffs.raw(N(grids=[g], ground=[h], data=data | dict(cliff={0: face}))) is not None  # a river's bank may well have a steep foot
    assert cliffs.raw(N(grids=[g], ground=[h], data=data | dict(cliff={0: face}, sea={0: wet}))) is None


def test_the_lip_is_no_bush():
    g, h, wet, _ = _river()
    top = np.maximum(h, np.roll(h, -1, 1))  # the highest return in a cell is from the ground beside it, up the slope
    top[:, -1] = h[:, -1]
    top[60, 180] += .8  # a real one, on the plain
    scan = N(ground=h, surface=top, roof=np.zeros_like(h), measured=np.ones_like(wet))
    w = N(grids=[g], ground=[h], data=dict(scans=[scan], classes=[np.full((512, 512), surface.GRASS, np.uint8)]))
    low, n = plants.ground(w)
    assert low[60, 180] > 40 and n == 1


def test_it_is_as_pale_as_seen_from_the_air():
    g, h, wet, air = _river()
    w = N(grids=[g], ground=[h], data=dict(bank={0: np.zeros_like(wet)}, wet={0: wet}, aerial=air))
    w.data["raw"] = torn = np.zeros_like(wet)
    torn[20:90, 103:113] = True
    c = np.full((512, 512, 3), .15, np.float32)
    out = cliffs.pale(w, c)
    assert np.allclose(out[80:140, 212:220].mean(), .2 + .36 * (.15 * 1.5 ** 2.2 - .2), rtol=.1)  # (and no paler than dry earth can be)
    assert np.allclose(out[:, 300:], .15)


def test_the_flights_own_sun_is_taken_off_a_bank():
    """A round island with banks to all sides, photographed with the sun in the east."""
    g = Grid(256, 256)
    x, z = np.broadcast_arrays(*g.centres())
    r = np.hypot(x, z)
    h = np.clip((60 - r) * .8, 0, 8).astype(np.float32)
    torn = (r > 50) & (r < 60)
    lit = np.where(torn, .25 * (1 + .5 * x / np.maximum(r, 1)), .25)
    w = N(grids=[g], ground=[h])
    air = np.repeat(lit[..., None], 3, 2)
    fair = air / cliffs._sunward(w, torn, air)[..., None]
    east, west = (fair[torn & (np.sign(x) == s) & (np.abs(z) < 20) & (r > 52) & (r < 58)].mean() for s in (1, -1))
    assert abs(east / west - 1) < .12 and lit[torn & (x > 45)].mean() > 1.8 * lit[torn & (x < -45)].mean()
    assert (cliffs._sunward(w, torn & (x > 40), air) == 1).all()  # where all of it faces one way nothing can be told


def test_a_scan_s_loose_hem_ends_in_the_land():
    """Land that falls sixty metres on forty: how far out it comes at each height."""
    from photocopy import bigwall
    w = N(height=lambda x, z: np.interp(-np.asarray(z), [-20, 20], [0, 60]))
    path = np.column_stack([np.arange(100.0), np.zeros(100)])
    one = dict(cell=1.0, y=0.0, full=np.zeros((80, 100), bool), off=np.zeros((80, 100)), path=path, face=np.tile([0.0, 1.0], (100, 1)))
    out = bigwall._land(w, one, 4)
    assert out.shape == (20, 25)
    assert abs(out[2, 5] - (20 - 10 * 40 / 60)) < 2 and abs(out[12, 5] - (20 - 50 * 40 / 60)) < 2
    assert np.isnan(out[17:]).all()


def test_a_scanned_wall_goes_on_down_as_far_as_the_land_has_one():
    from photocopy import bigwall
    y = (np.arange(60) + .5) * 3
    land = np.where(y > 60, 10 - (y - 60) * .3, 10 + (60 - y) * 2.0)[:, None] * np.ones((1, 50))  # a slope up to sixty metres, and a wall from there on
    foot = np.full(50, 45)
    foot[:10] = -1  # nobody scanned anything here
    out = bigwall._toe(land.astype(np.float32), foot, 3.0)
    assert out[24:45, 14:].all() and not out[:18].any() and not out[45:].any() and not out[:, :10].any()


def test_a_dry_place_has_no_water_to_ask_about():
    g, h, wet, air = _river()
    c = np.full((512, 512, 3), .15, np.float32)
    assert cliffs.pale(N(grids=[g], ground=[h], data=dict(wet={}, aerial=air)), c) is c
    out = cliffs.pale(N(grids=[g], ground=[h], data=dict(bank={0: np.zeros_like(wet)}, wet={}, aerial=air, raw=np.zeros_like(wet))), c)
    assert np.allclose(out, .15)


def test_a_picture_older_than_the_bank_does_not_paint_it_green():
    g, h, wet, air = _river()
    air[80:120, 206:226] = (.35, .55, .3)  # the river has come this far since
    w = N(grids=[g], ground=[h], data=dict(bank={0: np.zeros_like(wet)}, wet={0: wet}, aerial=air))
    w.data["raw"] = np.zeros_like(wet)
    w.data["raw"][20:90, 103:113] = True
    out = cliffs.pale(w, np.full((512, 512, 3), .15, np.float32))[90:110, 210:222]
    assert (out[..., 1] < 1.1 * out[..., 0]).all()


def test_the_wall_of_a_gorge_is_no_earth():
    g = Grid(64, 128)
    x, z = g.centres()
    for slope, earth in ((1.1, True), (2.6, False)):
        h = np.clip((x - 5) * slope, 0, 14 * slope).astype(np.float32)
        wet = x < 3
        w = N(grids=[g], ground=[h], data={"bank": {0: (x > 3) & (x < 21)}, "wet": {0: wet}, "sand": {}, "aerial": None})
        m = cliffs.raw(w)
        assert (m is not None and m[:, 74:80].mean() > .8) == earth


def test_the_edge_at_the_water_makes_no_rock_of_a_plain_seen_from_orbit():
    """The Yamuna behind the Taj Mahal: a bank of ten metres in silt, sheer only because the river's own bed was let into it."""
    g = Grid(256.0, 512)
    x, _ = g.centres()
    x = np.broadcast_to(x, (512, 512))
    h = np.interp(x, [-300, 0, 1, 40, 300], [0, 0, 9, 11, 12]).astype(np.float32)
    w = N(data={}, origin_elevation=160.0)
    by = (np.abs(x) < 30) & (np.abs(x.T) < 100)
    seen = lambda metres: cliffs.banks(w, g, h, {}, np.full(h.shape, metres >= 20))[by].mean()
    assert seen(30) > .99  # nothing else says that this is rock
    assert seen(1) < .5  # a laser has seen it stand like that


def test_a_hillside_over_the_gorge_is_no_bank():
    # the same slope of earth at the water's edge, and on top of a wall forty metres above it
    g = Grid(64, 128)
    x, _ = g.centres()
    for lift in (0, 40):
        h = (np.clip((x - 5) * 1.1, 0, 15.4) + lift * (x > 3)).astype(np.float32)
        w = N(grids=[g], ground=[h], data={"bank": {0: (x > 6) & (x < 21)}, "wet": {0: x < 3}, "sand": {}, "aerial": None})
        assert (cliffs.raw(w) is not None) == (lift == 0)
    # and where the satellite sees a broad bank green, it has grown over
    sat = np.full((128, 128, 3), (.08, .13, .07), np.float32)
    h = np.clip((x - 5) * 1.1, 0, 15.4).astype(np.float32)
    w = N(grids=[g], ground=[h], data={"bank": {0: (x > 3) & (x < 21)}, "wet": {0: x < 3}, "sand": {}, "aerial": None, "sats": [sat]})
    assert cliffs.raw(w) is None
    # a low narrow one as well over a harbour's still water, which cuts into nothing; a river does
    h = np.clip((x - 5) * 1.1, 0, 5.5).astype(np.float32)
    for sea in (False, True):
        w = N(grids=[g], ground=[h], data={"bank": {0: (x > 3) & (x < 21)}, "wet": {0: x < 3}, "sand": {}, "aerial": None, "sats": [sat]} | ({"sea": {0: x < 3}} if sea else {}))
        assert (cliffs.raw(w) is None) == sea


def test_the_level_skin_behind_a_brink_goes_only_where_the_ground_comes_up_for_it():
    """At Mather Point the skin beside the rail was torn open, and one looked through it into the hollow behind the wall."""
    g, sheet = Grid(64, 128), Grid(64, 64)
    _, z = g.centres()
    h = np.where(z < 0, 0, -np.clip(z * 3, 0, 30)).astype(np.float32) * np.ones((128, 128), np.float32)
    near = np.asarray(h[::2, ::2])
    hollow = {0: h - 4, "near": near - 4}
    w = N(grids=[g], ground=[h], data=dict(sheet=dict(grid=sheet, ground=near), lands=dict(near=dict(ground=near)), under={k: v.copy() for k, v in hollow.items()}))
    x, zz = np.meshgrid(np.arange(-20, 20.5, .5), np.arange(-12, .5, .5))  # level skin, up to the brink
    at = np.column_stack([x.ravel(), np.zeros(x.size), zz.ravel()])
    k = np.arange(x.size).reshape(x.shape)
    Q = np.stack([k[:-1, :-1], k[1:, :-1], k[1:, 1:], k[:-1, 1:]], -1).reshape(-1, 4)
    up = np.tile([0.0, 1.0, 0.0], (len(at), 1))
    (left, _, _, _, quads), = cliffs._no_hem(w, [(at, up, np.ones_like(up), np.zeros((len(at), 2)), Q)])
    mid = left[quads].mean(1)
    assert mid[:, 2].min() > -5 and len(quads) >= 80 * 2  # what is far from the brink is ground, and the last steps are still skin
    ground = lambda X, Z: g.sample(w.data["under"][0], X, Z)
    gone = np.setdiff1d(np.round(at[Q].mean(1)[:, 2], 2), np.round(mid[:, 2], 2))
    assert len(gone) and (ground(np.zeros(len(gone)), gone) > -.1).all()  # wherever none is left the ground is there
