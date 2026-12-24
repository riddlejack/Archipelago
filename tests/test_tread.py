"""A dirt track no map knows, copied off a photo into the ground."""
from copy import copy

import numpy as np

from photocopy import parts, surface, tread
from photocopy.unfold import ground


def test_a_track_is_burnt_into_the_ground_and_runs_on_behind(world, camera):
    w = copy(world)
    n = 2048
    w.data = dict(world.data, classes=[np.full((n, n), surface.GRASS, np.uint8)], colours=[np.full((n, n, 3), (.07, .1, .04), np.float32)])
    h, wide = 420, 630
    c = camera.scaled(wide)
    c.cy, c.height = c.cy * h / c.height, h
    px = np.column_stack([v.ravel() + .5 for v in np.meshgrid(np.arange(wide), np.arange(h))])
    near = ground(world, c, px)
    R = c.rays(px)
    P = c.position + R * (1 / np.maximum(near, 1e-6) / (R @ -c.rotation()[:, 2]))[:, None]
    a = np.radians(c.yaw)
    ahead, side = (P[:, 0] - c.x) * np.sin(a) - (P[:, 2] - c.z) * np.cos(a), (P[:, 0] - c.x) * np.cos(a) + (P[:, 2] - c.z) * np.sin(a)
    on = (near > 0) & (np.abs(side - .5) < 1.5)
    kind = np.where(near <= 0, parts.SKY, np.where(on, parts.EARTH, parts.GRASS)).reshape(h, wide)
    image = np.where(on[:, None], (170, 140, 105), (90, 115, 60)).reshape(h, wide, 3).astype(np.uint8)
    up = dict(near=near.reshape(h, wide), lies=near.reshape(h, wide) > 0, camera=c)
    assert tread.lay(w, "one", up, image, (kind, np.ones((h, wide))), log=lambda s: None)

    g = w.grids[0]
    at = lambda f, s: w.data["classes"][0][int((c.z - np.cos(a) * f + np.sin(a) * s - g.cz + g.half) / (2 * g.half / n)), int((c.x + np.sin(a) * f + np.cos(a) * s - g.cx + g.half) / (2 * g.half / n))]
    assert [at(f, .5) for f in (12, 8, 0, -8)] == [surface.SOIL] * 4
    assert [at(f, s) for f in (12, 8, 0) for s in (-3.5, 4.5)] == [surface.GRASS] * 6
    assert at(-40, .5) == surface.GRASS
    warm = w.data["colours"][0][w.data["classes"][0] == surface.SOIL].mean(0)
    assert warm[0] > 1.2 * warm[2]
    tread.undo(w, "one")
    assert (w.data["classes"][0] == surface.GRASS).all() and np.allclose(w.data["colours"][0], (.07, .1, .04))


def test_gravel_earth_and_dry_grass_beside_a_road_are_told_apart_by_hue():
    rng = np.random.default_rng(2)
    road, stones, bare, straw, leaves = (np.array(v) for v in ((.40, .47, .41), (.38, .41, .32), (.41, .42, .30), (.34, .36, .20), (.27, .31, .15)))
    light = np.vstack([np.exp(rng.normal(0, .02, (500, 3))) * v * rng.uniform(.5, 1.5, (500, 1)) for v in (road, stones, bare, straw, leaves)])
    said = np.repeat([surface.ASPHALT, surface.SOIL, surface.SOIL, surface.SOIL, surface.SCRUB], 500).astype(np.uint8)
    got = tread._told(light, said, light).reshape(5, 500)
    assert [np.bincount(v).argmax() for v in got] == [surface.ASPHALT, surface.GRAVEL, surface.SOIL, surface.GRASS, surface.SCRUB]
    gray = np.repeat(light @ [[.2126], [.7152], [.0722]], 3, 1)  # a black and white photo says nothing of hue
    assert (tread._told(gray, said, gray) == said).all()


def test_a_yard_of_gravel_beside_a_road_is_laid_and_the_gravel_the_map_has_goes_as_pale(world, camera):
    n, h, wide = 2048, 840, 1260
    c = camera.scaled(wide)
    c.cy, c.height, c.pitch = c.cy * h / c.height, h, 0.0
    px = np.column_stack([v.ravel() + .5 for v in np.meshgrid(np.arange(wide), np.arange(h))])
    near = ground(world, c, px)
    R = c.rays(px)
    P = c.position + R * (1 / np.maximum(near, 1e-6) / (R @ -c.rotation()[:, 2]))[:, None]
    a, g = np.radians(c.yaw), world.grids[0]
    far = lambda x, z: ((x - c.x) * np.sin(a) - (z - c.z) * np.cos(a), (x - c.x) * np.cos(a) + (z - c.z) * np.sin(a))
    Z, X = np.mgrid[0:n, 0:n] * (2 * g.half / n) - g.half
    ahead, side = far(X + g.cx, Z + g.cz)
    K = np.where(np.abs(side) < 3, surface.ASPHALT, np.where(np.abs(side) < 4.5, surface.GRAVEL, surface.GRASS)).astype(np.uint8)
    K[(ahead > 45) & (ahead < 100) & (side > 4.5) & (side < 14)] = surface.SOIL  # the picture from above has the yard as bare ground
    K[(ahead > 10) & (ahead < 30) & (side < -20) & (side > -30)] = surface.SOIL
    was = np.select([(K == surface.ASPHALT)[..., None], (K == surface.GRAVEL)[..., None]], [(.075, .075, .077), (.12, .08, .06)], (.13, .13, .07)).astype(np.float32)
    w = copy(world)
    w.data = dict(world.data, classes=[K.copy()], colours=[was.copy()])
    f, s = far(P[:, 0], P[:, 2])
    yard = (s > 3) & (s < 9) & (f > 20) & (f < 75)
    kind = np.where(near <= 0, parts.SKY, np.where(np.abs(s) < 3, parts.ROAD, np.where(yard | (np.abs(s) < 4.5), parts.EARTH, parts.GRASS))).reshape(h, wide)
    image = np.select([(np.abs(s) < 3)[:, None], (yard | (np.abs(s) < 4.5))[:, None]], [(165, 175, 168), (168, 172, 150)], (125, 132, 85)).reshape(h, wide, 3).astype(np.uint8)
    assert tread.lay(w, "one", dict(near=near.reshape(h, wide), lies=near.reshape(h, wide) > 0, camera=c), image, (kind, np.ones((h, wide))), log=lambda s: None)
    now, colour = w.data["classes"][0], w.data["colours"][0]
    laid = now[(ahead > 48) & (ahead < 60) & (side > 5) & (side < 8)]
    assert len(laid) and (laid == surface.GRAVEL).mean() > .9  # further out than grass is told from brush
    assert (now[(ahead > 85) & (ahead < 98) & (side > 5) & (side < 13)] == surface.GRAVEL).all() and (now[(ahead > 12) & (ahead < 28) & (side < -21) & (side > -29)] != surface.GRAVEL).all()
    strip = (K == surface.GRAVEL) & (np.abs(ahead - 15) < 10)
    assert colour[strip].mean() > 1.8 * was[strip].mean() and colour[strip].mean(0)[0] < 1.35 * colour[strip].mean(0)[2]
    assert (now[K == surface.ASPHALT] == surface.ASPHALT).all()
    tread.undo(w, "one")
    assert (w.data["classes"][0] == K).all() and np.allclose(w.data["colours"][0], was)
