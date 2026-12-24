"""Posts and rails in a photo become real ones."""
import cv2
import numpy as np

from photocopy import sticks
from photocopy.raster import Grid


def drawn(*bars, size=(600, 900)):
    m = np.zeros(size, np.uint8)
    for a, b, r in bars:
        d = np.array(b, float) - a
        n = np.array([-d[1], d[0]]) / np.hypot(*d) * r
        cv2.fillPoly(m, [np.int32([a + n, b + n, b - n, a - n])], 1)
    return m > 0


def test_a_gate_is_taken_apart():
    bars = [((200, 500), (205, 100), 12), ((600, 520), (600, 90), 14), ((150, 140), (700, 130), 10), ((320, 510), (590, 200), 5)]
    got = sticks.find(drawn(*bars))
    assert len(got) == 4
    for a, b, r in bars:
        a, b = np.array(a), np.array(b)
        if a[1] < b[1]:
            a, b = b, a
        s = min(got, key=lambda s: np.hypot(*(s.a - a)) + np.hypot(*(s.b - b)))
        assert np.hypot(*(s.a - a)) < 15 and np.hypot(*(s.b - b)) < 15 and abs(s.r.mean() - r) < 1.5
        assert s.cut == (False, False)


def test_a_pole_that_leaves_the_picture_is_known_to():
    s, = sticks.find(drawn(((960, 420), (620, 80), 9)))
    assert s.cut == (True, False)


def test_a_bush_has_no_poles_in_it():
    rng = np.random.default_rng(4)
    m = np.zeros((600, 900), np.uint8)
    for x, y in rng.normal((450, 380), (90, 60), (400, 2)):
        cv2.circle(m, (int(x), int(y)), int(rng.integers(6, 22)), 1, -1)
    assert not sticks.find(m > 0)


def test_the_wood_keeps_its_grain_and_not_its_shading():
    s = sticks.Stick(np.array([300.0, 520.0]), np.array([300.0, 80.0]), np.full(20, 14.0, np.float32))
    x = np.linspace(-1, 1, 28)
    im = np.full((600, 900, 3), 200, np.uint8)
    streak = np.where(np.arange(600) // 6 % 2, 90, 70)
    im[:, 286:314] = np.clip(streak[:, None] * (1 - 0.5 * x), 0, 255)[..., None].astype(np.uint8)
    im[300:330, 286:314] = [60, 120, 240]  # a rail before it
    free = np.zeros((600, 900), bool)
    free[80:520, 286:314] = True
    strip, rough = sticks.wood(im, s, free)
    side = strip.mean((1, 2))
    assert side.max() < 1.25 * side.min()
    assert strip.std(1).mean() > 0.1 * strip.mean() and strip[..., 2].mean() < 1.1 * strip[..., 0].mean()


def test_thin_ones_count_only_beside_a_post():
    from photocopy import sticks
    rail = dict(a=[0, 1, 0], b=[3, 1, 0], r=[.03, .03])
    post = dict(a=[3, 0, 0], b=[3, 2, 0], r=[.09, .08])
    stalks = [dict(a=[9 + k * .1, 0, 0], b=[9, 1, .3], r=[.02, .02]) for k in range(3)]
    assert sticks._built([rail, *stalks, post]) == [True, False, False, False, True]
    assert sticks._built([rail, post | dict(stands=False)]) == [False, False]


def test_a_post_behind_a_beam_is_one_post():
    m = drawn(((400, 520), (396, 60), 12), ((100, 200), (700, 204), 12))
    m[185:219, 300:500] = True  # the beam and what is tied to it there hide the post
    got = sticks.find(m)
    assert sum(abs((s.b - s.a)[1]) > 0.9 * s.long for s in got) == 1


def test_a_bent_log_keeps_its_bend():
    y = np.arange(80, 520)
    m = np.zeros((600, 900), bool)
    for v in y:
        x = 400 + 6 * np.sin((v - 80) / 440 * np.pi)
        m[v, int(x - 14):int(x + 14)] = True
    s, = sticks.find(m)
    assert 3 < np.ptp(s.bend) < 9 and abs(s.middle(0.5)[0, 0] - 406) < 2.5


def test_two_logs_laid_together_are_two():
    m = drawn(((150, 200), (740, 200), 9), ((180, 218), (700, 218), 9))
    s = max(sticks.find(m), key=lambda s: s.long)
    two = sticks._parted(np.full((600, 900, 3), 90, np.uint8), m, s)
    assert len(two) == 2 and abs(two[0].long - two[1].long) > 40
    m = drawn(((150, 200), (740, 200), 18))
    s, = sticks.find(m)
    assert len(sticks._parted(np.full((600, 900, 3), 90, np.uint8), m, s)) == 1


def test_a_rail_too_thin_to_have_a_distance_hangs_between_its_posts():
    up = lambda x, r: sticks.Stick(np.array([x, 500.0]), np.array([x, 100.0]), np.full(9, r))
    rail = sticks.Stick(np.array([212.0, 300.0]), np.array([585.0, 296.0]), np.full(9, 3.0))
    loose = sticks.Stick(np.array([300.0, 400.0]), np.array([420.0, 396.0]), np.full(9, 3.0))
    got = sticks._nailed([(up(200, 12.0), np.array([.1, .1])), (up(600, 12.0), np.array([.08, .08])), (rail, None), (loose, None)], np.zeros((600, 900), bool))
    assert len(got) == 3
    s, near = got[2]
    assert np.allclose(near, [.1, .08]) and np.allclose([s.a[0], s.b[0]], [200, 600])


def test_of_two_that_cross_the_one_whose_edges_run_on_lies_in_front():
    def picture(beam_first):
        im = np.full((400, 600, 3), 200, np.uint8)
        post, beam = (slice(50, 380), slice(280, 320)), (slice(150, 180), slice(100, 500))
        for at, v in ((beam, 60), (post, 110)) if not beam_first else ((post, 110), (beam, 60)):
            im[at] = v
        return im
    r = lambda v: np.full(8, float(v))
    post, beam = sticks.Stick(np.array([300., 380.]), np.array([300., 50.]), r(20), (False, False), 1.0), sticks.Stick(np.array([100., 165.]), np.array([500., 165.]), r(15), (False, False), 1.0)
    pairs = [(post, np.array([.1, .1])), (beam, np.array([.1, .1]))]
    for first in (True, False):
        near = sticks._crossed(pairs, picture(first), 800.)[1][1].mean()
        assert (near > .101) == first and (near < .099) == (not first)


def test_a_short_post_strapped_beside_a_tall_one_is_a_log_of_its_own():
    rng = np.random.default_rng(3)

    def scene(short):
        im = np.full((600, 400, 3), (120, 150, 100), np.uint8)
        im[60:520, 180:220] = (125, 82, 50)
        if short:
            im[330:520, 222:262] = (125, 82, 50)
            im[330:520, 220:222] = (50, 32, 20)
        return np.clip(im + rng.normal(0, 4, im.shape), 0, 255).astype(np.uint8)

    tall = sticks.Stick(np.array([200., 60.]), np.array([200., 520.]), np.full(9, 20.), (False, False))
    found = sticks._strapped([(tall, np.array([.1, .1]))], scene(True))
    assert len(found) == 2 and found[0][0] is tall
    a, b = sorted((found[1][0].a, found[1][0].b), key=lambda v: v[1])
    assert abs(a[1] - 330) < 20 and abs(b[1] - 519) < 12 and abs(a[0] - 241) < 5
    assert abs(found[1][0].r.mean() - 20) < 4 and np.allclose(found[1][1], .1)
    assert len(sticks._strapped([(tall, np.array([.1, .1]))], scene(False))) == 1
    # the short one turned from the sun, and patchy: brown all the same, before green
    dim = scene(True).astype(float)
    dim[330:520, 222:262] *= np.where(np.arange(190) // 14 % 2, .42, .75)[:, None, None]
    found = sticks._strapped([(tall, np.array([.1, .1]))], dim.astype(np.uint8))
    assert len(found) == 2 and abs(found[1][0].r.mean() - 20) < 5 and abs(min(found[1][0].a[1], found[1][0].b[1]) - 330) < 25


def test_brown_posts_stay_brown_beside_grey_rails():
    rng = np.random.default_rng(5)
    brown, grey = np.array([.25, .16, .084]), np.array([.40, .33, .25])
    log = lambda of, light: (of * light * np.exp(rng.normal(0, .1, (sticks.ROWS + 4, sticks.WIDE, 1)))).astype(np.float32)
    strips = [log(brown, 1), log(brown, .2), log(grey, 1), log(grey, .1)]  # (one of each in the shade)
    out = [dict(r=[r], long=600) for r in (.17, .17, .05, .05)]
    post, shaded, rail, dim = (np.median(v, (0, 1)) for v in sticks._of_one_wood(strips, out))
    assert post[0] / post[2] > 2.2 > 1.9 > rail[0] / rail[2]
    assert post.mean() < .22 and rail.mean() > 1.4 * post.mean()  # neither is bleached
    assert shaded.mean() > .5 * post.mean() and dim.mean() > .5 * rail.mean()  # nor charred


def test_a_rail_lost_halfway_goes_as_far_as_the_others():
    rail = lambda x0, x1, y, r=5.: sticks.Stick(np.array([x0, y], float), np.array([x1, y], float), np.full(9, r))
    beam = rail(0, 1400, 100, 9.)
    a, b, short, c, over = sticks._laddered([rail(500, 1000, 500), rail(505, 1005, 540), rail(620, 900, 580), rail(495, 1010, 620), beam])
    assert short.a[0] == 500 and short.b[0] == 1005 and short.a[1] == 580
    assert a.a[0] == 500 and c.b[0] == 1010 and over is beam  # and no rail is as long as the beam over them
    assert sticks._laddered([rail(500, 1000, 500), rail(620, 900, 580)])[1].a[0] == 620  # two are no set


def test_a_post_the_rails_had_grown_into_is_found_without_them():
    im = np.full((700, 1400, 3), (150, 160, 120), np.uint8)
    m = np.zeros((700, 1400), np.uint8)
    bars = [((900, 80), (900, 640), 30), ((400, 300), (1380, 300), 12), ((400, 370), (1380, 370), 12), ((400, 440), (1380, 440), 12)]
    short = ((937, 640), (937, 260), 30)  # it touches the tall one, and the rails go across both
    for a, b, w in (short, *bars):
        cv2.line(m, a, b, 255, w)
        cv2.line(im, a, b, (110, 72, 44) if w > 20 else (120, 112, 100), w)
    seen = sticks._again(m > 0, sticks.find(m > 0), im)
    assert any(abs(s.a[0] - 937) < 6 and abs(s.r.mean() - 15) < 4 and abs(s.b[1] - 260) < 25 for s in seen)
    assert any(abs(s.a[0] - 900) < 6 and s.long > 480 for s in seen)


def test_a_rail_somebody_pointed_at_stands_over_the_foot_of_its_fence():
    from types import SimpleNamespace
    from photocopy.camera import Camera
    c = Camera(900, 600, y=1.7, f=700.0)
    world = SimpleNamespace(height=lambda x, z: np.zeros(np.shape(np.atleast_1d(x))))
    at = lambda *p: (lambda q: [float(q[0]) / 900, float(q[1]) / 600])(np.ravel(c.project(np.array([p]))[0]))
    said = dict(logs=[[at(-3, 1.1, -12), at(2, 1.0, -10), 0.14], [at(2, 1.3, -10), at(2, 0, -10)]], foot=[at(-3, 0, -12), at(2, 0, -10)], photo="here")
    logs, wrong = sticks.pointed([said, dict(logs=[[[0.1, 0.2], [7, 1]], "no"], photo="here"), dict(said, photo="elsewhere"), dict(fact="x")], "here")
    assert len(logs) == 2 and len(wrong) == 2
    u = dict(near=np.zeros((300, 450), np.float32), camera=c.scaled(450))
    each, wood, taken = sticks.stand(u, world, np.full((600, 900, 3), 120, np.uint8), np.zeros((600, 900), np.uint8), said=logs)
    ends = sorted(tuple(np.round(e, 1)) for s in each for e in (s["a"], s["b"]))
    want = sorted([(-3, 1.1, -12), (2, 1.0, -10), (2, 1.3, -10), (2, 0, -10)])
    assert np.abs(np.array(ends) - want).max() < 0.2
    assert abs(np.mean(each[0]["r"]) - 0.07) < 0.005 and abs(np.mean(each[1]["r"]) - 0.055) < 0.005 and taken.any()


def test_a_leaning_log_whose_foot_the_brush_hides_goes_on_down_to_the_ground():
    from types import SimpleNamespace
    from photocopy.camera import Camera
    c = Camera(900, 600, y=1.7, f=700.0)
    world = SimpleNamespace(height=lambda x, z: np.zeros(np.shape(np.atleast_1d(x))))
    at = lambda *p: (lambda q: [float(q[0]) / 900, float(q[1]) / 600])(np.ravel(c.project(np.array([p]))[0]))
    said = dict(logs=[[at(0, 1.9, -10), at(.5, .7, -10), .2], [at(-2, 1.2, -10), at(2, 1.1, -10), .1]], foot=[at(0, 0, -10)], photo="here")
    u = dict(near=np.zeros((300, 450), np.float32), camera=c.scaled(450))
    leg, rail = sticks.stand(u, world, np.full((600, 900, 3), 120, np.uint8), np.zeros((600, 900), np.uint8), said=sticks.pointed([said], "here")[0])[0]
    a, b = np.array(leg["a"]), np.array(leg["b"])
    foot = a + (a - b) / np.linalg.norm(a - b) * leg["past"]
    assert -.5 < foot[1] < 0 and foot[0] > .6 and rail["past"] == 0


def test_a_chip_of_wood_beside_a_log_goes_with_it():
    a, of = np.zeros((600, 900), np.uint8), np.zeros((300, 450), bool)
    a[100:500, 300:330] = 255  # the log
    of[50:250, 150:165] = True
    a[300:314, 332:344] = 255  # a chip along its side
    a[300:330, 600:630] = 255  # a sign further on
    left = sticks.without(a, of)
    assert not left[:, :500].any() and left[315, 615]


def test_a_shaving_of_a_beam_goes_and_the_sign_under_it_stays():
    a, of = np.zeros((1500, 2000), np.uint8), np.zeros((750, 1000), bool)
    a[400:470, 100:1900] = 255  # the beam
    of[200:231, 50:950] = True  # and what the log took of it: its lower edge was left
    a[470:560, 600:616] = a[470:560, 700:716] = a[540:560, 600:716] = 255  # what hangs from it
    left = sticks.without(a, of)
    assert not left[:470, :590].any() and not left[:, 726:].any() and left[485:555, 604:612].all() and left[545:555, 620:700].all()
    assert left[474:485, 604:612].all() and not left[:484, 630:690].any()  # its posts reach the beam, and the beam's own edge between them is gone


def test_thin_rails_go_silver_before_the_posts_they_are_nailed_to():
    brown = lambda n: np.tile(np.float32([.12, .08, .05]), (12, n, 1)) * (1 + .1 * np.sin(np.arange(n))[None, :, None])
    out = [dict(r=[r] * 4, long=200) for r in (.15, .14, .035, .04)]
    post, _, rail, _ = (np.median(v[2:-2], (0, 1)) for v in sticks._of_one_wood([brown(200).astype(np.float32) for _ in out], out))
    assert rail.mean() > 1.5 * post.mean() and rail[0] / rail[2] < .75 * post[0] / post[2]


def test_a_brace_lies_on_the_side_of_the_rails_the_photo_has_it():
    r = lambda v: np.full(8, float(v))
    rails = [(sticks.Stick(np.array([100., y]), np.array([500., y]), r(8)), np.array([.1, .1])) for y in (120., 200., 280.)]
    brace = (sticks.Stick(np.array([140., 330.]), np.array([460., 70.]), r(8)), np.array([.1, .1]))
    for first in (True, False):
        im = np.full((400, 600, 3), 200, np.uint8)
        for what in ("rails", "brace") if first else ("brace", "rails"):
            if what == "brace":
                cv2.line(im, (140, 330), (460, 70), (60, 60, 60), 16)
            else:
                for s, _ in rails:
                    cv2.line(im, tuple(s.a.astype(int).tolist()), tuple(s.b.astype(int).tolist()), (120, 120, 120), 16)
        got = sticks._braced([*rails, brace], im, 800.)
        assert all((n == m).all() for (_, n), (_, m) in zip(got[:3], rails))
        assert (got[3][1].mean() > .101) == first and (got[3][1].mean() < .099) == (not first)


def test_brush_in_a_row_is_no_log():
    """A dark tuft of grass at a river's edge once lay in the picture as a green pole."""
    from types import SimpleNamespace
    from photocopy.camera import Camera
    c = Camera(900, 600, y=1.7, f=700.0)
    world = SimpleNamespace(height=lambda x, z: np.zeros(np.shape(np.atleast_1d(x))))
    alpha = np.zeros((600, 900), np.uint8)
    for x in (200, 400, 600):
        cv2.line(alpha, (x, 180), (x, 470), 255, 26)
    q = (cv2.resize(alpha, (450, 300), interpolation=cv2.INTER_NEAREST) > 0) * np.float32(1 / 8)
    u = dict(near=q, camera=c.scaled(450), flat=q > 0)
    stood = lambda colour: sticks.stand(u, world, np.where(alpha[..., None] > 0, colour, (150, 180, 220)).astype(np.uint8), alpha)
    assert len(stood((125, 108, 90))[0]) == 3
    assert stood((104, 108, 80)) is None


def test_a_fence_that_leaves_the_photo_goes_on_beside_it_as_far_as_the_road():
    from types import SimpleNamespace
    from photocopy import surface
    g = Grid(64, 128)
    x, z = np.broadcast_arrays(*g.centres())
    kinds = np.where(x < -30, surface.ASPHALT, surface.GRASS)
    world = SimpleNamespace(grids=[g], height=lambda x, z, *_: np.full(np.shape(np.atleast_1d(x)), 3.0), data=dict(classes=[kinds], water_wet=[None]))
    log = lambda a, b, r, leaves=(0, 0): dict(a=list(a), b=list(b), r=[r] * 8, bend=[0.0] * 8, row=52, long=200, past=0.0, rough=.5, leaves=list(leaves))
    rails = [log((-4, 3 + h, -10), (-9, 3 + h, -10), .05, (0, -1)) for h in (.4, .8, 1.2)]
    posts = [log((-5, 3, -10.7), (-5, 4.5, -9.6), .06), log((-5, 3, -9.3), (-5, 4.5, -10.4), .06)]
    c = SimpleNamespace(x=0.0, z=0.0)
    more = sticks._runs_on(rails + posts, c, world)
    level = [s for s in more if abs(s["b"][1] - s["a"][1]) < .5]
    assert len(level) % 3 == 0 and len(more) - len(level) == 2 * len(level) // 3  # three rails and a buck a panel
    ends = np.array([s["b"] for s in level])
    assert -31 < ends[:, 0].min() < -22 and np.abs(ends[:, 2] + 10).max() < 5
    assert {round(float(np.mean([s["a"][1], s["b"][1]])) - 3, 1) for s in level} <= {.3, .4, .5, .7, .8, .9, 1.1, 1.2, 1.3}
    assert not sticks._runs_on([log((-4, 3.8, -10), (-9, 3.8, -10), .05)] + posts[:1], c, world)  # it ends within the photo: it ends


def test_a_strap_is_as_thin_as_somebody_said_and_takes_nothing_from_the_sign_it_holds():
    log = lambda a, b, r, **more: dict(a=list(a), b=list(b), r=[r] * 5, **more)
    post, beam = log((0, 0, 0), (0, 5, 0), .15), log((0, 5, 0), (4, 5, 0), .1, stands=False)
    strap, bar = log((2, 4.4, 0), (2, 5, 0), .0125, stands=False), log((1.7, 4.0, 0), (2.4, 4.0, 0), .04, stands=False)
    assert sticks._built([post, beam, strap, bar]) == [True, True, False, False]  # (what somebody pointed at is kept all the same)


def test_what_is_nailed_to_a_beam_overhead_is_as_far_off_as_the_beam():
    from types import SimpleNamespace
    from photocopy.camera import Camera
    c = Camera(900, 600, y=1.7, f=700.0)
    world = SimpleNamespace(height=lambda x, z: np.zeros(np.shape(np.atleast_1d(x))))
    at = lambda *p: (lambda q: [float(q[0]) / 900, float(q[1]) / 600])(np.ravel(c.project(np.array([p]))[0]))
    logs, _ = sticks.pointed([dict(logs=[[at(0, 4.2, -12), at(0, 4.7, -12), .03]], photo="here")], "here")
    s, near = sticks._told(logs[0], c, world, 900, 600)
    beam = sticks.Stick(np.array(at(-3, 4.5, -12)) * [900, 600], np.array(at(3, 4.5, -12)) * [900, 600], np.full(9, 8, np.float32))
    held = sticks._held(s, [(beam, np.array([1 / 12, 1 / 12]))])
    r = s.r * np.interp(np.linspace(0, 1, 9), [0, 1], held / near) / 700 * 12
    assert abs(r.mean() - .015) < .001
