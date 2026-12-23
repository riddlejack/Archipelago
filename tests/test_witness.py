"""What many people's photos of a place agree on."""

import numpy as np

from photocopy import dress, parts, surface, witness

OWN = {surface.SAND: np.array([.34, .26, .16]), surface.GRASS: np.array([.10, .12, .05]), "trees": np.array([.04, .06, .025]), "rock": np.array([.30, .25, .17]), surface.SOIL: np.array([.20, .15, .10])}
TRUE = {**OWN, "rock": np.array([.36, .25, .13])}  # the satellite had only seen what fell off the cliff


def photo(rng, true):
    """A picture of a beach under a cliff, with some light of its own and edited to somebody's taste."""
    what = np.zeros((300, 400), np.uint8)
    lin = np.full((300, 400, 3), .5, np.float32)
    warm, push = rng.normal(0, .18, 2), rng.normal(0, .12, 2)
    for i, (p, k) in enumerate(((parts.SAND, surface.SAND), (parts.GRASS, surface.GRASS), (parts.TREE, "trees"), (parts.ROCK, "rock"), (parts.EARTH, surface.SOIL))):
        c = true[k]
        orange = np.clip(np.log(c[0] / c[1]) * 2.5, 0, 1)
        q = c * np.exp([warm[0] + push[0] * orange, 0, warm[1] + push[1] * orange]) * np.exp(rng.normal(0, .2))
        what[60 * i:60 * i + 60] = p
        lin[60 * i:60 * i + 60] = q * np.exp(rng.normal(0, .15, (60, 400, 1)))
    s = np.where(lin <= .0031308, lin * 12.92, 1.055 * np.maximum(lin, 1e-6) ** (1 / 2.4) - .055)
    return (np.clip(s, 0, 1) * 255).astype(np.uint8), (what, np.full(what.shape, .95, np.float32))


def test_many_edits_cancel_and_the_rock_is_left():
    rng = np.random.default_rng(4)
    said = {str(i): witness.ask(*photo(rng, TRUE), OWN) | {"by": str(i)} for i in range(16)}
    (r, b), trust = witness.agree(said)["rock"]
    want = dress._parts(TRUE["rock"]) - dress._parts(OWN["rock"])
    assert trust > .5 and abs(r - want[1]) < .06 and abs(b - want[2]) < .07
    (r, b), _ = witness.agree(said)[surface.SAND]  # which the satellite had right
    assert abs(r) < .05 and abs(b) < .06
    m = dress.rocks({}, {}, said)(np.array([0., 10.]))
    assert m.shape == (2, 3) and m[0, 0] / m[0, 1] > 1.1 and m[0, 2] / m[0, 1] < .9


def test_too_few_say_nothing():
    rng = np.random.default_rng(5)
    said = {str(i): witness.ask(*photo(rng, TRUE), OWN) | {"by": "one"} for i in range(2)}
    assert witness.agree(said) == {} and dress.rocks({}, {}, said) is None
    assert dress.rocks({}, {}) is None and dress.tints({}, {}) == {}


def test_a_drawing_or_a_grey_picture_is_not_asked():
    im, named = photo(np.random.default_rng(6), TRUE)
    grey = np.repeat(im.mean(-1, keepdims=True).astype(np.uint8), 3, -1)
    assert witness.ask(grey, named, OWN) is None
