"""A river as an old photo has it: found in the picture, carried to the map, and laid there."""

from dataclasses import replace
from types import SimpleNamespace

import numpy as np

from photocopy import channel
from photocopy.camera import Camera
from photocopy.raster import Grid

HIGH = 40.0


def _place():
    """A level river 60 m wide that runs east at 100 to 160 m north of a lens 40 m up, on a flat a metre over the water."""
    g = Grid(256, 512)
    x, z = np.broadcast_arrays(*g.centres())
    wet = (z < -100) & (z > -160)
    ground = np.where(wet, -HIGH - 1.5, -HIGH + 1.0).astype(np.float32)
    w = SimpleNamespace(grids=[g], ground=[ground], data=dict(water_wet=[wet, None], water_level=[np.where(wet, -HIGH, 0).astype(np.float32), None]))
    w.grids.append(Grid(2048, 512))
    return w, g, wet


def _photo(far_bank: float, near_bank: float):
    c = Camera(width=1280, height=960, x=0, y=0, z=0, yaw=0, pitch=-16, f=1100.0)
    Y, X = np.mgrid[0:960, 0:1280]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    t = np.where(R[:, 1] < -.02, -HIGH / np.minimum(R[:, 1], -.02), np.inf)
    z = (R[:, 2] * t).reshape(X.shape)
    depth = (t * (R @ -c.rotation()[:, 2])).reshape(X.shape)
    rng = np.random.default_rng(0)
    v = np.where((z < near_bank) & (z > far_bank), 210 + rng.normal(0, 3, X.shape), 70 + rng.normal(0, 16, X.shape))
    land = np.where(np.isfinite(depth), 1 / np.where(np.isfinite(depth), depth, 1), 0).astype(np.float32)
    return np.repeat(np.clip(v, 0, 255).astype(np.uint8)[..., None], 3, 2), dict(camera=c, land=land, free=land), z


def test_the_river_is_seen_where_it_ran():
    w, g, wet = _place()
    image, u, z = _photo(-160, -118)  # the near bank stood 18 m further out
    seen = channel.water(w, u, image)
    river = (z < -118) & (z > -160)
    assert (seen & river).sum() > .93 * river.sum()
    assert (seen & ~river).sum() < .05 * river.sum()


def test_a_bank_that_moved_is_moved_back():
    w, g, wet = _place()
    image, u, _ = _photo(-180, -118)
    q = channel.read(w, u, image)
    x, z = np.broadcast_arrays(*g.centres())
    middle = np.abs(x) < 30
    assert q["dry"][middle & (z > -115) & (z < -103)].mean() > .9
    assert q["wet"][middle & (z < -163) & (z > -177)].mean() > .9
    assert not q["wet"][middle & (z > -95)].any() and not q["dry"][middle & (z < -122)].any()
    w.data["channel"] = q
    now, more, ground = channel.then(w, g, wet, w.data["water_level"][0], w.ground[0])
    assert not now[middle & (z > -115) & (z < -103)].any() and now[middle & (z < -163) & (z > -177)].mean() > .9
    assert (ground[middle & (z > -115) & (z < -103)] > -HIGH).mean() > .9  # stones, dry
    assert (ground[more] < -HIGH).all()


def test_a_river_that_has_not_moved_stays():
    w, g, wet = _place()
    image, u, _ = _photo(-160, -100)
    assert channel.read(w, u, image)["much"] < 300


def test_no_river_nothing_to_say():
    w, g, wet = _place()
    image, u, _ = _photo(-160, -100)
    w.data["water_wet"] = [np.zeros_like(wet), None]
    assert channel.read(w, u, image) is None
    assert channel.then(w, g, wet, wet * 1.0, w.ground[0]) is None


def test_trees_before_the_river_are_no_bank():
    w, g, wet = _place()
    image, u, _ = _photo(-160, -100)
    c = u["camera"] = replace(u["camera"], pitch=-6)  # so that the near bank lies under the frame
    Y, X = np.mgrid[0:960, 0:1280]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    t = np.where(R[:, 1] < -.02, -HIGH / np.minimum(R[:, 1], -.02), np.inf)
    z, depth = (R[:, 2] * t).reshape(X.shape), (t * (R @ -c.rotation()[:, 2])).reshape(X.shape)
    rng = np.random.default_rng(0)
    crowns = (Y > 780 + 60 * np.sin(X / 40.0)) & (np.abs(X - 640) < 420)  # they stand on the bank under the frame, and show against the water
    river = (z < -100) & (z > -160) & ~crowns
    v = np.where(river, 210 + rng.normal(0, 3, X.shape), 40 + rng.normal(0, 16, X.shape))
    u["land"] = u["free"] = np.where(np.isfinite(depth), 1 / np.where(np.isfinite(depth), depth, 1), 0).astype(np.float32)
    q = channel.read(w, u, np.repeat(np.clip(v, 0, 255).astype(np.uint8)[..., None], 3, 2))
    assert (q["seen"] & crowns).sum() < .1 * crowns.sum()
    assert not q["dry"].any()


def test_an_islet_that_was_not_there_yet_goes_whole():
    w, g, wet = _place()
    image, u, _ = _photo(-160, -100)
    x, z = np.broadcast_arrays(*g.centres())
    islet = np.hypot(x, z + 130) < 4
    w.data["water_wet"][0] = wet & ~islet
    w.ground[0][islet] = -HIGH + .5
    assert channel.read(w, u, image)["wet"][islet].all()


def test_a_strip_of_bank_along_the_lower_edge_is_ground_down_to_the_lens():
    w, g, wet = _place()  # today the river runs from 100 to 160 m; in the photo its near bank stood ten metres further out, with trees on it
    image, u, _ = _photo(-160, -110)
    c = u["camera"] = replace(u["camera"], pitch=2.5)  # so that the frame ends 104 m out
    Y, X = np.mgrid[0:960, 0:1280]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    t = np.where(R[:, 1] < -.02, -HIGH / np.minimum(R[:, 1], -.02), np.inf)
    z, depth = (R[:, 2] * t).reshape(X.shape), (t * (R @ -c.rotation()[:, 2])).reshape(X.shape)
    rng = np.random.default_rng(0)
    crowns = Y > 890 + 70 * np.sin(X / 25.0)  # with gaps between them down to the ground
    river = (z < -110) & (z > -160) & ~crowns
    v = np.where(river, 210 + rng.normal(0, 3, X.shape), 40 + rng.normal(0, 16, X.shape))
    u["land"] = u["free"] = np.where(np.isfinite(depth), 1 / np.where(np.isfinite(depth), depth, 1), 0).astype(np.float32)
    q = channel.read(w, u, np.repeat(np.clip(v, 0, 255).astype(np.uint8)[..., None], 3, 2))
    x, z = np.broadcast_arrays(*g.centres())
    near = np.abs(x) < 35
    assert q["dry"][(z > -107) & (z < -101) & near].mean() > .9  # under the frame too
    assert not q["dry"][(z < -114) & near].any()


def test_a_shore_that_stood_further_in_shelves_and_a_bluff_there_stays():
    w, g, wet = _place()
    x, z = np.broadcast_arrays(*g.centres())
    w.ground[0][(z < -160) & (x < 0)] = -HIGH + 2.2  # laid down since
    w.ground[0][(z < -160) & (x >= 0)] = -HIGH + 9  # a bluff
    more = (z < -160) & (z > -178)
    w.data["channel"] = dict(grid=g, wet=more, dry=np.zeros_like(wet))
    _, _, ground = channel.then(w, g, wet, w.data["water_level"][0], w.ground[0])
    row = lambda a, b, on: ground[(z < a) & (z > b) & on] + HIGH
    assert row(-179, -181, x < -10).max() < .5 and row(-190, -193, x < -10).max() < 1.4
    assert np.allclose(row(-179, -200, x > 10), 9) and np.allclose(row(-225, -240, x < -10), 2.2)
    assert np.allclose(ground[(z > -90)], -HIGH + 1)  # the other bank is as it was


def test_a_speck_of_dry_ground_in_the_stream_is_water():
    w, g, wet = _place()
    image, u, _ = _photo(-180, -118)
    w.data["channel"] = channel.read(w, u, image)
    x, z = np.broadcast_arrays(*g.centres())
    snag, island = np.hypot(x, z + 135) < 4, np.hypot(x - 60, (z + 140)) < 9
    now, more, ground = channel.then(w, g, wet & ~snag & ~island, w.data["water_level"][0], np.where(snag | island, -HIGH + .3, w.ground[0]))
    assert now[snag].all() and (ground[snag] < -HIGH).all()
    assert not now[island].any()  # 250 square metres are a place of their own
