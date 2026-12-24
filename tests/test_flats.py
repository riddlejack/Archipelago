"""An old photo of a river: the open stones beside it, and the trees along the near bank."""
from types import SimpleNamespace

import numpy as np

from photocopy import flats, surface, unfold
from photocopy.camera import Camera
from photocopy.raster import Grid

W, H = 640, 480


def place():
    """Somebody 30 metres up looks north over a level river, 40 to 140 metres off, with a flat of stones behind it."""
    g = Grid(300, 300)
    x, z = np.broadcast_arrays(*g.centres())
    wet = (z < -40) & (z > -140)
    ground = np.where(wet, -1.0, 1.0).astype(np.float32)
    height = lambda a, b, *_: np.where((np.asarray(b) < -40) & (np.asarray(b) > -140), 0.0, 1.0)
    data = dict(water_wet=[wet], water_level=[np.zeros((g.n, g.n), np.float32)], classes=[np.full((2 * g.n, 2 * g.n), surface.FOREST, np.uint8)],
                colours=[np.full((2 * g.n, 2 * g.n, 3), .05, np.float32)])
    w = SimpleNamespace(grids=[g], ground=[ground], height=height, data=data)
    c = Camera(W, H, x=0.0, y=31.0, z=0.0, yaw=0.0, pitch=-15.0, f=600.0)
    r, q = np.mgrid[0:H, 0:W]
    ray = c.rays(np.column_stack([q.ravel() + .5, r.ravel() + .5]))
    t = np.where(ray[:, 1] < -.01, -30 / np.minimum(ray[:, 1], -.01), np.inf)
    P = c.position + ray * np.where(np.isfinite(t), t, 0)[:, None]
    land = np.where(np.isfinite(t), 1 / np.maximum(t * (ray @ -c.rotation()[:, 2]), 1e-6), 0).reshape(H, W).astype(np.float32)
    river = (np.isfinite(t) & (P[:, 2] < -40) & (P[:, 2] > -140)).reshape(H, W)
    return w, dict(land=land, free=land, camera=c, river=river, wet=river), river


def test_the_stones_of_its_day_lie_where_the_photo_is_open(monkeypatch):
    w, u, river = place()
    was = w.data["classes"][0].copy()
    image = np.where(river, 200, 150).astype(np.uint8)
    monkeypatch.setattr(unfold, "woods", lambda im, shape: np.zeros(shape, np.float32))
    assert flats.lay(w, "old", u, image, log=lambda *_: None)
    K, g = w.data["classes"][0], w.grids[0]
    z = np.repeat(np.broadcast_arrays(*g.centres())[1][:, :1], 2)
    new = K == surface.GRAVEL
    assert new[(z < -145) & (z > -180)].any() and not new[(z < -42) & (z > -138)].any() and not new[z > -38].any()
    flats.undo(w, "old")
    assert (w.data["classes"][0] == was).all()
    monkeypatch.setattr(unfold, "woods", lambda im, shape: np.ones(shape, np.float32))  # a wood stands there
    assert not flats.lay(w, "old", u, image, log=lambda *_: None)


def test_tree_tops_before_the_river_stand_on_the_near_bank():
    w, u, river = place()
    rng = np.random.default_rng(1)
    trees = np.zeros((80, 12), np.float32)
    trees[:, 0], trees[:, 2], trees[:, 1], trees[:, 3], trees[:, 4] = rng.uniform(-60, 60, 80), rng.uniform(-260, -200, 80), 1, 9, 2
    assert not len(unfold.along_the_edge(u, w, trees))
    dark = river.copy()
    dark[H - 40:, :W // 2] = False  # at the left, crowns hide the lower forty rows
    new = unfold.along_the_edge(dict(u, river=dark, camera=Camera(W, H, x=0.0, y=31.0, z=0.0, yaw=0.0, pitch=-15.0, f=600.0)), w, trees)
    assert len(new) and new[:, 0].max() < 3 and new[:, 2].min() > -41
    top, _ = u["camera"].project(new[:, :3] + np.array([[0, 1, 0]]) * new[:, 3:4])
    assert top[:, 1].min() > H - 42


def test_a_scrap_of_a_far_crown_is_as_far_as_its_wood():
    q = np.zeros((200, 300), np.float32)
    q[100:] = 1 / 130
    q[96:102, 200:206] = 1 / 43  # leaves at the top of it, misread
    q[120:, 20:60] = 1 / 12  # and a post that stands before it
    out = unfold._of_the_wood(q, q > 0)
    assert np.allclose(out[96:102, 200:206], 1 / 130) and np.allclose(out[120:, 20:60], 1 / 12)


def test_a_scar_on_a_bluff_lies_bare_as_the_photo_has_it():
    w, u, river = place()
    g = w.grids[0]
    x, z = np.broadcast_arrays(*g.centres())
    w.ground[0] = np.where(z < -141, 1 + .7 * (-141 - z), w.ground[0]).astype(np.float32)  # over the river a slope climbs
    c = u["camera"] = Camera(W, H, x=0.0, y=31.0, z=0.0, yaw=0.0, pitch=0.0, f=600.0)
    r, q = np.mgrid[0:H, 0:W]
    ray = c.rays(np.column_stack([q.ravel() + .5, r.ravel() + .5]))
    t = np.linspace(1, 320, 1400)
    depth = np.full(H * W, np.inf)
    for s in t[::-1]:  # the slope as a ray meets it first
        P = c.position + ray * s
        top = np.where(P[:, 2] < -141, 1 + .7 * (-141 - P[:, 2]), 0.0)
        depth = np.where(P[:, 1] <= top, s, depth)
    P = c.position + ray * np.where(np.isfinite(depth), depth, 0)[:, None]
    land = np.where(np.isfinite(depth), 1 / np.maximum(depth * (ray @ -c.rotation()[:, 2]), 1e-6), 0).reshape(H, W).astype(np.float32)
    water = ((P[:, 2] < -40) & (P[:, 2] > -140)).reshape(H, W)
    u = dict(land=land, free=land, camera=c, river=water, wet=water)
    scar = (np.abs(P[:, 0]) < 12).reshape(H, W) & np.isfinite(depth).reshape(H, W) & ~water
    image = np.where(scar, 190, 40).astype(np.uint8)
    assert flats.lay(w, "old", u, image, log=lambda *_: None)
    K = w.data["classes"][0][::2, ::2]
    seen = (z < -146) & (z > -165)
    assert (K == surface.SOIL)[seen & (np.abs(x) < 9)].mean() > .8 and not (K == surface.SOIL)[seen & (np.abs(x) > 16)].any()
    on = flats.bared(w, "old", np.array([[0., 0, z] for z in range(-162, -148, 2)] + [[40., 0, -152], [900., 0, 0]]))
    assert on[:7].sum() > 4 and not on[7:].any()  # and no tree stands on it
    flats.undo(w, "old" + flats.BLUFF)
    assert not (w.data["classes"][0] == surface.SOIL).any()
