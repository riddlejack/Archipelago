"""The photo stood up in the place: the network is played by the truth, with its scale taken away."""
from dataclasses import replace
from types import SimpleNamespace

import numpy as np
import pytest

from photocopy import unfold as U
from photocopy.camera import Camera

POST = 14.0


@pytest.fixture(scope="module")
def stood(world, camera):
    h, w = 420, 630
    c = camera.scaled(w)
    c.cy, c.height = c.cy * h / c.height, h
    Y, X = np.mgrid[0:h, 0:w] + 0.5
    near = U.ground(world, c, np.column_stack([X.ravel(), Y.ravel()])).reshape(h, w)
    # a post on the ground, 14 m off, thirty centimetres wide and four metres tall
    a, f = np.radians(c.yaw + 6), np.radians(c.yaw)
    x, z = c.x + np.sin(a) * POST, c.z - np.cos(a) * POST
    y = float(world.height(x, z)[0])
    px, d = c.project(np.array([[x, y, z], [x, y + 4, z]]))
    half = 0.15 * c.f / d[0]
    post = (abs(X - px[0, 0]) < half) & (Y < px[0, 1]) & (Y > px[1, 1])
    near[post] = 1 / d[0]
    world = replace(world, data={**world.data, "scans": [object(), None]})  # as if a laser had flown here
    keep, U.nearness = U.nearness, lambda image: (near * 7.3).astype(np.float32)
    try:
        u = U.unfold(world, camera, np.zeros((h, w, 3), np.uint8), log=lambda s: None)
    finally:
        U.nearness = keep
    assert u is not None
    return dict(u=u, post=post, near=near, d=float(d[0]), at=(x, y, z), ahead=(np.sin(f), -np.cos(f)))


def test_a_post_stands_at_its_own_distance(stood):
    q = stood["u"]["near"][stood["post"]]
    assert (q > 0).mean() > 0.6
    assert 1 / np.median(q) == pytest.approx(stood["d"], rel=0.06)


def test_the_ground_is_told_from_what_stands_on_it(stood):
    lies, near = stood["u"]["lies"], stood["near"]
    close = (near > 1 / 60) & (near < 1 / 4) & ~stood["post"]
    assert lies[close].mean() > 0.7
    assert lies[stood["post"]].mean() < 0.3


def test_guessed_trees_give_way_to_what_the_photo_sees(stood, camera):
    x, y, z = stood["at"]
    s, c = stood["ahead"]
    tree = lambda q, side=0.0: [camera.x + s * q - c * side, y, camera.z + c * q + s * side, 9, 2.0, 0, .1, .1, .1]
    T = np.array([tree(18, 1.0), tree(-30), [camera.x + 0.5, y, camera.z, 9, 2.0, 0, .1, .1, .1]], np.float32)
    assert U.gone(stood["u"], T, True).tolist() == [True, False, True]


def test_it_survives_being_written_down(stood, world, tmp_path):
    import gzip
    d = U.write(tmp_path / "u.gzb", stood["u"], world)
    b = np.frombuffer(gzip.decompress((tmp_path / "u.gzb").read_bytes()), np.uint8).reshape(3, d["height"], d["width"]).astype(np.uint16)
    v = np.cumsum((b[0] << 8) + b[1], axis=1, dtype=np.uint16)
    assert np.abs((v >> 1) / 32767 * d["top"] - stood["u"]["near"]).max() < d["top"] / 30000
    assert (v & 1)[stood["u"]["lies"] | U.mapped(stood["u"], world)].all()
    assert not b[2].any()


def test_a_front_that_keeps_the_photo_lies_flat_on_its_wall(stood, world, tmp_path):
    import gzip
    u = stood["u"]
    on = np.zeros(u["near"].shape, bool)
    on[100:140, 60:110] = True
    d = U.write(tmp_path / "u.gzb", dict(u, fronts=on, built=np.full(on.shape, u["near"].max() / 2, np.float32)), world)
    b = np.frombuffer(gzip.decompress((tmp_path / "u.gzb").read_bytes()), np.uint8).reshape(3, *on.shape).astype(np.uint16)
    v = np.cumsum((b[0] << 8) + b[1], axis=1, dtype=np.uint16)
    assert (b[2] == on).all() and (v & 1)[on].all()
    assert np.ptp(v[on]) == 0 and abs((v[on][0] >> 1) / 32767 * d["top"] - u["near"].max() / 2) < d["top"] / 30000


def test_people_get_their_trousers_back():
    from photocopy import people
    near = np.full((300, 400), 0.2, np.float32)
    near[60:300, 150:210] = 3.0  # somebody, down to the edge of the frame
    near[200:212] = 3.1  # the railing they lean on
    who = np.zeros((600, 800), np.float32)
    who[120:380, 300:420] = 1  # only the coat was found
    m = people.whole(who, near)
    assert m[400:590, 310:410].mean() > 0.95
    assert m[:, :280].max() < 0.1 and m[:, 440:].max() < 0.1


def test_an_edited_photo_does_not_colour_the_ground(world, stood):
    from photocopy import dress, surface
    u, near = stood["u"], world.data["classes"][0].copy()
    mown = near == surface.GRASS
    mown[:, (np.arange(near.shape[1]) // 40) % 2 == 0] = False
    near[mown] = surface.SOIL  # ploughed strips: it takes two kinds of ground to tell one from the other
    world = replace(world, data=dict(world.data, classes=[near, *world.data["classes"][1:]]))
    h, w = u["free"].shape
    image = np.full((h, w, 3), (150, 120, 90), np.uint8)  # a brown day
    seen = dress.learn(world, u, image)
    t = dress.tints({"a": seen})
    assert t and all(np.ptp(v) < 1e-3 for k, v in t.items() if k != "trees")  # it says how bright each kind is; what hue, the satellite measured
    k = max((k for k in t if k != "trees"), key=lambda k: abs(t[k][0] - 1))
    c = np.full((4, 4, 3), 0.1, np.float32)
    kinds = np.full((4, 4), k, np.uint8)
    kinds[0] = surface.SNOW
    out = dress.dress(c, kinds, t)
    assert np.allclose(out[0], 0.1) and not np.allclose(out[1:], 0.1)


def test_an_edited_photo_does_not_repaint_the_place():
    from photocopy import dress
    # five things in view, each a little off what the satellite measured, then a photo editor pushes warm colours to orange and lifts everything
    true = {1: (0.10, -0.35), 2: (0.02, -0.55), 3: (0.16, -0.30), 4: (0.05, -0.15), "trees": (-0.2, -0.6)}
    push = lambda h: np.array([0.35, -0.30]) * np.exp(-((h[0] - 0.1) ** 2 + (h[1] + 0.35) ** 2) / 0.5)
    own = {1: (0.03, 0.02), 2: (-0.02, 0.0), 3: (0.0, 0.03), 4: (0.12, -0.02), "trees": (0.0, 0.0)}
    one = {k: (0.4, *(push(h) + own[k]), 9000, *h) for k, h in true.items()}
    for k, h in true.items():
        kept = dress.left(one, one[k][1:3], h, k)
        assert np.abs(kept).max() < 0.13 and np.abs(kept).max() < 0.5 * np.abs(push(h)).max() + 0.02, (k, kept)
    assert dress.left(one, one[4][1:3], true[4], 4)[0] > dress.left(one, one[2][1:3], true[2], 2)[0]  # what is truly redder stays redder
    # the cliff beside them: its rock keeps its own colour too
    rock = dict(light=0.2, hue=[float(x) for x in push((0.1, -0.3))], own=[0.1, -0.3], beds=None, n=20000)
    assert np.abs(dress.left(one, rock["hue"], rock["own"], most=0.24)).max() < 0.12


def test_a_wood_across_the_river_stands_upright():
    from types import SimpleNamespace

    from photocopy import unfold
    from photocopy.camera import Camera
    # twenty metres of trees begin a hundred metres off; the network has their tops leaning a third farther back
    c = Camera(300, 200, 0.0, 2.0, 0.0, 0, 4, 0, 400.0)
    height = lambda x, z, what="ground": np.where((np.asarray(z, float) < -100) & (what == "top"), 20.0, 0.0) * np.ones(np.shape(np.atleast_1d(x)))
    w = SimpleNamespace(height=lambda x, z, what="ground": np.atleast_1d(height(x, np.atleast_1d(z), what)))
    Y, X = np.mgrid[0:200, 0:300]
    top, foot = c.project(np.array([[0, 20.0, -100.0]]))[0][0, 1], c.project(np.array([[0, 0.0, -100.0]]))[0][0, 1]
    stands = (Y > top) & (Y < foot - 2)
    lean = 1 / (100 * (1 + 0.33 * (foot - Y) / (foot - top)))
    q = np.where(stands, lean, 0).astype(np.float32)
    out, on = unfold.by_crowns(w, c, q, stands)
    assert on[stands].mean() > 0.97
    P = c.rays(np.column_stack([X[on] + .5, Y[on] + .5]))
    z = P[:, 2] / (P @ -c.rotation()[:, 2]) / out[on]
    assert np.abs(z + 100).max() < 4


def test_nothing_is_seen_through_measured_ground(stood):
    u = stood["u"]
    if u["measured"]:
        stands = (u["near"] > 0) & ~u["lies"]
        assert (u["land"][stands] > 1.3 * u["near"][stands]).mean() < 0.05


def test_a_bank_that_faces_the_camera_wears_the_photo(world, camera, monkeypatch):
    """Brush on a cut bank, which the network reads as beyond it: the photo stands on the bank, not behind it or nowhere."""
    h, w = 420, 630
    truth = U.ground

    def ground(world, c, px, *more):
        q = truth(world, c, px, *more)
        return np.where((px[:, 0] < 0.3 * c.width) & (px[:, 1] > 0.6 * c.height), 1 / 6, q)
    c = camera.scaled(w)
    c.cy, c.height = c.cy * h / c.height, h
    Y, X = np.mgrid[0:h, 0:w] + 0.5
    near = truth(world, c, np.column_stack([X.ravel(), Y.ravel()])).reshape(h, w)
    bank = (X < 0.3 * w) & (Y > 0.6 * h)
    near[bank] = 1 / 9
    monkeypatch.setattr(U, "ground", ground)
    monkeypatch.setattr(U, "nearness", lambda image: (near * 7.3).astype(np.float32))
    world = replace(world, data={**world.data, "scans": [object(), None]})
    u = U.unfold(world, camera, np.zeros((h, w, 3), np.uint8), log=lambda s: None)
    on = u["near"][int(0.68 * h):h - 8, 8:int(0.27 * w)]
    assert u["measured"] and (np.abs(1 / np.maximum(on, 1e-6) - 6) < 0.4).mean() > 0.95


def test_a_gate_the_network_bends_stands_up_straight():
    """Two posts and a beam nine metres off, turned a little, read as leaning and bulging."""
    from scipy import ndimage
    c = Camera(x=0, y=1.6, z=0, yaw=0, pitch=0, roll=0, f=500, cx=400, cy=300, width=800, height=600)
    m = np.zeros((600, 800), bool)
    m[100:400, 200:216] = m[100:400, 600:616] = m[110:124, 200:616] = True
    x = (np.arange(800) + .5 - 400) / 500
    true = np.broadcast_to((1 + .3 * x) / 9, m.shape)  # an upright plane
    y = np.linspace(0, 1, 600)[:, None]
    bent = np.where(m, true * (1 + .12 * np.sin(5 * y)), 0).astype(np.float32)
    lab, n = ndimage.label(m)
    q = bent.copy()
    assert U._upright(q, lab, ndimage.find_objects(lab), np.bincount(lab.ravel()), c)[0] == 1
    off = lambda v: np.abs(v[m] / true[m] - 1)
    assert off(q).max() < .1 < off(bent).max()  # its foot on the ground sets the rest right
    for post in (slice(200, 216), slice(600, 616)):  # and each post as far off at its top as at its foot
        assert np.ptp(q[130:390, post].mean(1)) < 1e-4


def test_a_post_is_cut_at_the_photo_s_own_edge():
    """The network's reading is coarse and has steps; the photo knows where the wood ends."""
    from photocopy import unfold
    H, W = 400, 600
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    true = np.abs(x - 300 - (y - 200) * 0.12) < 14  # a leaning post against a bright sky
    rng = np.random.default_rng(3)
    image = np.where(true[..., None], (70, 52, 38), (120, 170, 225)) + rng.normal(0, 6, (H, W, 3))
    coarse = np.asarray([[true[r * 4 + 2, c * 4 + 2] for c in range(W // 4)] for r in range(H // 4)])
    coarse[40:43, 74:76] = False  # and a hole in it that the photo does not show
    cut = unfold.cut_out(np.clip(image, 0, 255).astype(np.uint8), coarse) > 127
    steps = np.repeat(np.repeat(coarse, 4, 0), 4, 1)
    assert (cut != true).mean() < 0.35 * (steps != true).mean()
    assert cut[162:170, 296:303].all()


def test_what_the_frame_saws_through_is_known():
    from photocopy import unfold
    q = np.zeros((200, 300), np.float32)
    q[120:, 0:60] = 1 / 9  # a bush cut off by the left edge
    q[60:140, 150:158] = 1 / 9  # a whole post
    q[60:90, 240:] = 1 / 90  # a wood far off, that runs out of the frame
    sawn = unfold.by_the_frame(q, q > 0)
    assert sawn[150:190, 10:50].all() and not sawn[:, 140:].any()


def test_a_gate_with_one_rail_out_of_the_picture_is_still_whole():
    from photocopy import unfold
    q = np.zeros((200, 300), np.float32)
    q[40:160, 60:72] = q[40:160, 220:232] = q[40:52, 60:232] = 1 / 9  # two posts and a beam
    q[120:128, 220:] = 1 / 9  # a rail that runs on past the right edge
    q[150:, 130:134] = q[150:156, 110:150] = 1 / 5  # a thistle with its foot below the picture
    sawn = unfold.by_the_frame(q, q > 0)
    assert not sawn[:145, :280].any() and sawn[122, 296:].all() and sawn[152, 115:145].all()


def test_an_old_photo_says_how_tall_the_trees_were():
    """A wood before a river: the photo shows water over the lower half of what stands there today."""
    from photocopy import unfold
    from photocopy.camera import Camera
    c = Camera(width=600, height=400, x=0, y=40, z=0, yaw=0, pitch=-4, f=600)
    v, u_ = np.mgrid[:400, :600] + 0.5
    R = c.rays(np.column_stack([u_.ravel(), v.ravel()]))
    F = -c.rotation()[:, 2]
    down = np.where(R[:, 1] < -1e-3, -40 / np.minimum(R[:, 1], -1e-3) * (R @ F), 1e5).reshape(400, 600)  # flat ground 40 m below, how far off
    free = (1 / down).astype(np.float32)
    trees = np.array([(x, 0, -300, 24, 3) for x in np.linspace(-60, 60, 13)], float)
    px, d = c.project(np.array([(0, 10, -300.0)]))
    wood = v > px[0, 1]  # then no taller than ten metres
    free[wood] = 1 / 300
    wet = ~wood & (R[:, 1] < -1e-3).reshape(400, 600)
    share, lost = unfold.as_they_were(dict(camera=c, free=free, sure=wet, wet=wet), trees, np.zeros(13, bool))
    assert not lost.any() and np.all(np.abs(share * 24 - 10) < 2.5)
    assert unfold.as_they_were(dict(camera=c, free=free, sure=None), trees, np.zeros(13, bool))[0].min() == 1


def test_a_wood_is_told_from_open_ground_by_its_streaks():
    from scipy import ndimage

    from photocopy.unfold import woods
    rng = np.random.default_rng(2)
    n = rng.standard_normal((400, 600))
    tall, flat = ndimage.gaussian_filter(n, (6, 1.2)), ndimage.gaussian_filter(n, (1.2, 6))
    im = np.where(np.arange(600)[None] < 300, tall / tall.std(), flat / flat.std())
    got = woods(np.clip(110 + 35 * im, 0, 255).astype(np.uint8), (400, 600))
    assert np.median(got[60:340, 40:260]) > .9 and np.median(got[60:340, 340:560]) < .1


def test_a_small_thing_by_itself_stands_at_one_distance():
    from photocopy import unfold
    q, alpha = np.full((60, 200), 1 / 400, np.float32), np.zeros((120, 400), np.uint8)
    alpha[40:60, 60:76] = 255
    q[20:30, 30:38] = 1 / 12
    q[29, 30:38] = 1 / 60  # its lower edge trails off
    alpha[90:120] = 255  # the bank below is no small thing
    q[45:60] = np.linspace(1 / 30, 1 / 8, 15)[:, None]
    out = unfold.lone(q, alpha)
    assert np.allclose(out[20:30, 30:38], 1 / 12)
    assert np.allclose(out[45:60], q[45:60])


def test_no_pole_is_made_up_where_the_photo_looks_over_it():
    import base64
    from photocopy import unfold

    class Flat:
        def height(self, x, z, what="top"):
            return np.zeros(np.shape(x))

    c = Camera(width=400, height=300, x=0.0, y=1.6, z=0.0, yaw=90.0, pitch=5.0, roll=0.0, f=300.0)
    free = np.full((300, 400), 1e-4, np.float32)
    free[:, 200:] = 1 / 5  # on the right something stands five metres off, and hides what is behind it
    o = unfold.overlooked(dict(camera=c, free=free), Flat())
    on = np.unpackbits(np.frombuffer(base64.b64decode(o["bits"]), np.uint8))[:o["n"] ** 2].reshape(o["n"], o["n"])
    at = lambda x, z: on[int((z - o["z"]) / o["cell"]), int((x - o["x"]) / o["cell"])]
    assert at(40, -10) and not at(40, 10) and not at(-40, 0)


def test_a_wood_felled_since_an_old_photo_stands_again():
    from types import SimpleNamespace

    from scipy import ndimage

    from photocopy import surface, unfold
    from photocopy.raster import Grid
    from photocopy.camera import Camera
    # an eye forty metres up; the photo is all wood on the left and all open ground on the right, and today trees stand only far off on the right
    c, rng = Camera(600, 400, 0.0, 40.0, 0.0, 0, -8, 0, 500.0), np.random.default_rng(2)
    n = rng.standard_normal((400, 600))
    tall, flat = ndimage.gaussian_filter(n, (6, 1.2)), ndimage.gaussian_filter(n, (1.2, 6))
    im = np.clip(110 + 35 * np.where(np.arange(600)[None] < 300, tall / tall.std(), flat / flat.std()), 0, 255).astype(np.uint8)
    trees = np.zeros((400, 12), np.float32)
    trees[:, 0], trees[:, 2], trees[:, 3], trees[:, 4] = rng.uniform(150, 260, 400), rng.uniform(-420, -300, 400), 12, 2.5
    g = Grid(512, 512)
    kinds = np.full((512, 512), surface.GRASS)
    kinds[:, :240] = surface.BED  # a river takes no trees, whatever the photo looks like
    w = SimpleNamespace(grids=[g], data=dict(classes=[kinds]), height=lambda x, z, what="ground": np.zeros(np.shape(x)))
    Y, X = np.mgrid[0:400, 0:600]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    free = np.maximum(-R[:, 1] / 40 / (R @ -c.rotation()[:, 2]), 1 / 3000).reshape(400, 600).astype(np.float32)
    got = unfold.as_they_stood(dict(camera=c, free=free, sure=None, wet=np.zeros((400, 600), bool)), w, trees, im, reach=600.0)
    assert len(got) > 100 and got.shape[1] == 12
    px = c.project(got[:, :3])[0]
    assert (px[:, 0] < 330).all() and got[got[:, 2] > -500, 0].min() > -34


def test_trees_by_guesswork_beside_the_lens_and_far_off_at_once():
    from photocopy import unfold
    from photocopy.camera import Camera
    c = Camera(300, 200, 0.0, 1.6, 0.0, 0, 0, 0, 250.0)
    trees = np.array([[2.5, 0, -3, 9, 2.4], [1, 0, -15, 9, 2], [-8, 0, -40, 12, 3], [10, 0, -90, 12, 3]], np.float32)
    u = dict(camera=c, free=np.full((200, 300), 1 / 200, np.float32), near=np.zeros((200, 300), np.float32))
    for old in (False, True):
        for surveyed in (False, True):
            assert unfold.gone(u, trees, surveyed, old).shape == (4,)
    assert unfold.gone(u, trees, False)[1:].all()  # the photo sees two hundred metres


def test_from_a_bluff_the_land_below_gives_the_scale(monkeypatch):
    from types import SimpleNamespace

    from photocopy import solid, unfold
    from photocopy.camera import Camera
    # a lens eighty metres up over a plain, a strip of the bluff's own edge at the foot of the frame that the network reads twice too near
    c = Camera(300, 200, 0.0, 80.0, 0.0, 0, -12, 0, 300.0)
    height = lambda x, z, what="ground": np.where(np.asarray(z, float) > -20, 70.0, 0.0)
    w = SimpleNamespace(height=lambda x, z, what="ground": np.atleast_1d(height(x, z)), data={}, grids=[])
    Y, X = np.mgrid[0:200, 0:300]
    true = unfold.ground(w, c, np.column_stack([X.ravel() + .5, Y.ravel() + .5])).reshape(200, 300)
    d = (true * 700 * np.where(true > 1 / 60, 2.2, 1)).astype(np.float32)
    monkeypatch.setattr(unfold, "nearness", lambda image: d)
    monkeypatch.setattr(unfold, "measured", lambda *a: True)
    monkeypatch.setattr(solid, "standing", lambda *a: None)
    u = unfold.unfold(w, c, np.zeros((200, 300, 3), np.uint8), log=lambda *a: None)
    far = (true > 1 / 800) & (true < 1 / 150)
    assert np.quantile(np.abs(u["free"][far] / true[far] - 1), .95) < .1


def test_a_bank_of_bushes_that_leans_back_does_not_stand():
    from photocopy import unfold
    from photocopy.camera import Camera
    c = Camera(300, 200, 0.0, 1.6, 0.0, 0, 0, 0, 250.0)
    Y, X = np.mgrid[0:200, 0:300]
    down = np.maximum(Y + .5 - 100, 1e-3) / 250
    slope = down / 1.6 * 1.15  # a hand above the ground, all of it
    wall = np.full((200, 300), 1 / 9)
    q, stands = np.zeros((200, 300), np.float32), np.zeros((200, 300), bool)
    stands[120:190, 10:130] = stands[60:140, 170:280] = True
    q[120:190, 10:130], q[60:140, 170:280] = slope[120:190, 10:130], wall[60:140, 170:280]
    stands[30:34, 20:260], q[30:34, 20:260] = True, 1 / 9  # and a rail
    got = unfold.sprawl(q, c, stands)
    assert got[135:175, 30:110].min() > .9 and got[60:140, 170:280].max() < .1 and got[30:34].max() < .1


def test_a_glint_on_the_bonnet_and_a_patch_of_far_road_are_swept_away():
    from photocopy import unfold
    q, alpha = np.full((200, 300), 1 / 13, np.float32), np.zeros((400, 600), np.uint8)
    hand = np.zeros((200, 300), bool)
    hand[170:] = True
    alpha[330:338, 300:316] = 255  # the glint
    alpha[200:204, 100:220], q[98:104] = 255, 1 / 70  # the road
    alpha[240:246, 50:400] = 255  # a rail thirteen metres off
    got = unfold._swept(alpha, hand, q, 250.0)
    assert not got[325:345].any() and not got[195:210].any() and (got[240:246, 50:400] == 255).all()


def test_a_bush_the_photo_shows_is_planted_and_a_wall_is_not():
    from types import SimpleNamespace

    c = Camera(width=1000, height=750, pitch=-8, f=800)
    h, w = 750, 1000
    near, leafy = np.zeros((h, w), np.float32), np.ones((h, w), np.float32)
    world = SimpleNamespace(height=lambda x, z, what="top": np.zeros(np.shape(x)))
    (a, b), _ = c.project(np.array([[0, 0, -8.], [0, 1.1, -8.]]))
    near[int(b[1]):int(a[1]), int(a[0]) - 60:int(a[0]) + 60] = .1
    u = dict(near=near, leafy=leafy, flat=np.zeros((h, w), bool), camera=c)
    B = U.bushes(u, world)
    assert len(B) and np.abs(B[:, 0]).max() < 2.5 and .7 < B[:, 2].max() < 1.5
    assert len(U.bushes(u | dict(leafy=0 * leafy), world)) == 0
    # a meadow seen low is leaves all the way up as well, and as far off as the bare ground is
    assert len(U.bushes(u | dict(land=near), world)) == 0 and len(U.bushes(u | dict(land=near / 2), world)) == len(B)
    assert len(U.bushes(u | dict(land=near * 2), world)) == len(B)  # (a network that takes a near bank for a far one is no reason to clear it)


def test_a_bush_is_no_broader_than_its_leaves_in_the_photo():
    c = Camera(width=1000, height=750, pitch=0, f=800)
    on = np.zeros((750, 1000), bool)
    on[:, 520:] = True  # leaves from there to the edge of the frame, and beside them the verge
    side = np.array([1.0, 0.0])
    (px, *_), _ = c.project(np.array([[.3, c.y, -6.]]))
    assert px[0] > 520
    aside, broad = U._room(c, on, np.array([.3, c.y, -6.]), side, 1.5)
    (a, *_), _ = c.project(np.array([[.3 + aside - broad / 2, c.y, -6.]]))
    assert a[0] > 505 and .7 < broad < 1.5 and aside > 0
    assert U._room(c, np.ones_like(on), np.array([.3, c.y, -6.]), side, 1.5) == (0.0, 1.5)


def test_what_stands_on_a_lip_is_not_planted_on_the_slope_behind_it():
    from types import SimpleNamespace

    c = Camera(width=1000, height=750, pitch=-12, f=800)
    ground = lambda x, z, what="top": np.where(np.asarray(z, float) > -7, 0.0, np.maximum(-12.0, (np.asarray(z, float) + 7) * .8))
    near = np.zeros((750, 1000), np.float32)
    (a, b), _ = c.project(np.array([[0, 0, -5.], [0, .8, -6.6]]))
    near[int(b[1]):int(a[1]), 300:700] = .2  # a clump, from its foot to its twigs
    B = U.bushes(dict(near=near, leafy=np.ones((750, 1000), np.float32), flat=np.zeros((750, 1000), bool), camera=c), SimpleNamespace(height=ground))
    assert len(B) and B[:, 1].min() > -7.6


def test_nothing_is_planted_that_hides_what_the_photo_shows():
    import base64
    from types import SimpleNamespace
    c = Camera(width=1000, height=750, pitch=-4, f=800)
    Y, X = np.mgrid[0:750, 0:1000]
    R = c.rays(np.column_stack([X.ravel() + .5, Y.ravel() + .5]))
    d = np.where(R[:, 1] < -1e-3, -c.y / np.minimum(R[:, 1], -1e-3) * (R @ -c.rotation()[:, 2]), np.inf)  # bare flat ground and the sky
    near = np.where(np.isfinite(d), 1 / d, 0).reshape(750, 1000).astype(np.float32)
    (a, b), _ = c.project(np.array([[3., 0, -10.], [3., 2.2, -10.]]))
    near[int(b[1]):int(a[1]), int(a[0]) - 60:int(a[0]) + 60] = .1  # a tall bush, ten metres off
    got = U.ceiling(dict(near=near, free=np.full((750, 1000), 1 / 600, np.float32), camera=c), SimpleNamespace(height=lambda x, z, what="top": np.zeros(np.shape(x))))
    top = np.frombuffer(base64.b64decode(got["tops"]), np.uint8).reshape(got["n"], got["n"])
    at = lambda x, z: int(top[int((z - got["z"]) / got["cell"]), int((x - got["x"]) / got["cell"])])
    assert at(-2, -10) < 14 and at(0, -20) < 14  # knee-high at most
    leaves = U.ceiling(dict(near=near, free=np.full((750, 1000), 1 / 600, np.float32), camera=c, leafy=np.ones((750, 1000)), flat=X < 500), SimpleNamespace(height=lambda x, z, what="top": np.zeros(np.shape(x))))
    knee = np.frombuffer(base64.b64decode(leaves["tops"]), np.uint8).reshape(got["n"], got["n"])
    assert knee[int((-10 - got["z"]) / got["cell"]), int((1 - got["x"]) / got["cell"])] == round(U.KNEE * 20)
    assert at(3, -9.9) > 30 and at(0, 10) == 255  # as tall as it likes; and behind the photographer nobody knows


def test_the_grass_cut_out_with_a_fence_stays_behind_and_the_rail_stands():
    import cv2
    from photocopy import unfold
    from photocopy.camera import Camera
    from types import SimpleNamespace
    c = Camera(450, 300, y=1.7, f=350.0)
    world = SimpleNamespace(height=lambda x, z, of=None: np.zeros(np.shape(x)))
    q, alpha = np.zeros((300, 450), np.float32), np.zeros((600, 900), np.uint8)
    image = np.full((600, 900, 3), (120, 110, 100), np.uint8)
    leafy = np.zeros((300, 450), np.float32)
    q[170:172, 50:400] = q[190:230, 50:400] = 1 / 8  # a rail, and the grass at the foot of the fence
    q[40:230, 410:440] = 1 / 9  # a tall bush
    leafy[165:235, 40:] = leafy[40:235, 405:] = 1
    alpha[cv2.resize(q, (900, 600), interpolation=cv2.INTER_NEAREST) > 0] = 255
    got = unfold._browsed(alpha, dict(camera=c, leafy=leafy, flat=np.zeros(q.shape, bool)), q, world, image)
    assert (got[340:344, 100:800] > 0).all() and not got[376:464, 90:810].any() and (got[80:460, 824:876] > 0).all()
    # seen through bars it is read as gate, but no wood is green
    image[380:460, 100:800] = (120, 128, 70)
    got = unfold._browsed(alpha, dict(camera=c, leafy=leafy * 0, flat=np.zeros(q.shape, bool)), q, world, image)
    assert (got[340:344, 100:800] > 0).all() and not got[384:456, 110:790].any()
    # through a windscreen it is hardly green at all: a scrap of it at the foot of a log goes with the log
    image[:], leafy[:], q[:], alpha[:] = (120, 118, 112), 0, 0, 0
    q[190:204, 100:130] = q[60:74, 200:230] = 1 / 8  # the scrap, and a sign above
    alpha[380:408, 200:260] = alpha[120:148, 400:460] = 255
    log = np.zeros(q.shape, bool)
    log[100:200, 92:101] = log[50:61, 150:260] = True
    got = unfold._browsed(alpha, dict(camera=c, leafy=leafy, flat=np.zeros(q.shape, bool)), q, world, image, by=log)
    assert not got[380:408].any() and (got[124:144, 404:456] > 0).all()


def test_a_bush_cut_out_with_the_gate_it_stands_at_is_still_a_bush_and_says_how_green_it_is():
    from types import SimpleNamespace

    c = Camera(width=1000, height=750, x=0, y=1.6, z=0, yaw=0, pitch=0, f=700.0)
    world, near, leafy = SimpleNamespace(height=lambda x, z, *a: np.zeros(np.broadcast(x, z).shape)), np.zeros((750, 1000), np.float32), np.zeros((750, 1000), np.float32)
    image = np.full((750, 1000, 3), (150, 170, 190), np.uint8)
    for x, colour in ((-3, (110, 118, 95)), (0, (110, 118, 95)), (3, (60, 105, 45))):  # sage, sage, a rose, a metre high and ten off
        (a, top), (b, low) = (c.project(np.array([[x + s * .8, h, -10.]]))[0][0].astype(int) for s, h in ((-1, 1), (1, 0)))
        near[top:low, a:b], leafy[top:low, a:b], image[top:low, a:b] = .1, 1, colour
    B = U.bushes(dict(near=near, leafy=leafy, flat=near > 0, land=np.where(near > 0, .1, 0), camera=c), world, image=image)
    B = B[np.abs(B[:, 1] + 10) < 1]
    rose = B[:, 0] > 1.5
    assert rose.any() and (B[:, 0] < -1.5).any() and B[:, 2].max() > .9
    assert B[rose, 4].min() > .2 and np.abs(B[~rose, 4]).max() < .1


def test_a_thistle_head_with_nothing_under_it_goes_and_a_sign_on_its_hooks_stays():
    from photocopy import unfold
    survey, q, alpha = np.full((100, 200), 1 / 40, np.float32), np.full((100, 200), 1 / 40, np.float32), np.zeros((200, 400), np.uint8)
    survey[:30] = 0  # sky
    survey[85:] = 1 / 6
    taken = np.zeros((100, 200), bool)
    for x, y in ((30, 50), (80, 50), (130, 78), (170, 10)):  # adrift, hung from a beam, on the bank close by, against the sky
        alpha[2 * y:2 * y + 16, 2 * x:2 * x + 16], q[y:y + 8, x:x + 8] = 255, 1 / 5
    taken[44:47, 70:100] = True
    got = unfold._adrift(q, alpha, survey, taken)
    assert not got[100:116, 60:76].any()
    assert got[100:116, 160:176].all() and got[156:172, 260:276].all() and got[20:36, 340:356].all()


def test_a_young_wood_has_second_stems_and_brush_at_its_feet():
    rng = np.random.default_rng(8)
    n = 400
    trees = np.column_stack([rng.uniform(-150, 150, n), np.zeros(n), rng.uniform(-500, -200, n), rng.uniform(4, 10, n), rng.uniform(1, 2, n), np.zeros((n, 6)), np.arange(n) % 2]).astype(np.float32)
    grid = SimpleNamespace(n=400, rc=lambda x, z: (np.asarray(z) + 500, np.asarray(x) + 200), contains=lambda x, z: np.ones(len(x), bool))
    wet = np.zeros((400, 400), np.uint8)
    wet[:, 300:] = 1  # a river east of x = 100
    world = SimpleNamespace(data=dict(water_wet=[wet]), grids=[grid], height=lambda x, z, what="top": np.zeros(np.shape(x)))
    more = U.thicket(dict(camera=SimpleNamespace(x=0, z=0)), world, trees, ["picea-glauca", "populus-angustifolia"])
    assert 150 < len(more) < 350 and (more[:, 11] == 1).all()  # leaf trees only
    assert more[:, 0].max() < 101 and more[:, 3].max() < 9


def test_no_tree_stands_in_the_light_of_a_glade():
    from types import SimpleNamespace
    h, w = 300, 600
    rng = np.random.default_rng(1)
    image = np.repeat(rng.integers(30, 60, (1, w)), h, 0).astype(np.uint8)  # a wood: upright streaks
    image[120:150, 200:300] = 130  # a glade in it
    image[260:] = 220  # and the river
    river = np.zeros((h, w), bool)
    river[260:] = True
    open_ = U.glades(image, (h, w), river)
    assert open_[124:146, 206:294].all() and open_[:100].mean() < .02 and not open_[262:].any() and not open_[180:255].any()
    cam = SimpleNamespace(x=0., z=0., project=lambda P: (np.column_stack([300 + P[:, 0], 250 - 10 * P[:, 1]]), np.full(len(P), 100.)))
    u = dict(camera=cam, free=np.full((h, w), 1 / 100, np.float32))
    row = lambda x, y, tall: [x, y, -100, tall, 2]
    share = U.below_the_light(u, np.array([row(-50, 8, 12), row(-50, 11, 5), row(100, 8, 12), row(-50, 0, 5)], np.float32), open_)
    assert .1 < share[0] < .45 or share[0] == 0
    assert share[1] == 0 and share[2] == 1 and share[3] == 1  # rooted in it; beside it; and low before it
