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
