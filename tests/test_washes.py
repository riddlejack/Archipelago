"""Towns known for one color: the walls, the steps and the houses (photocopy/washes.py)."""
import colorsys

import pytest

from photocopy import facades as fa, vernacular, washes

CHAOUEN = (35.1688, -5.2636)


def hue(c):
    r, g, b = (int(c[i:i + 2], 16) / 255 for i in (1, 3, 5))
    return colorsys.rgb_to_hls(r, g, b)[0] * 360


@pytest.mark.parametrize("cc,at,low,high", [("MA", CHAOUEN, 190, 230), ("ES", (36.6245, -5.1705), 190, 230), ("MX", (20.931, -89.018), 30, 50)])
def test_most_of_the_houses_wear_the_towns_color(cc, at, low, high):
    home = vernacular.local(dict(cc=cc), *at)
    blue = sum(n for k, n in home.low if low < hue(fa.FAMILIES[k].walls[0]) < high or low < hue(fa.FAMILIES[k].trim[0]) < high)
    assert blue > .85 * sum(n for _, n in home.low)


def test_yard_walls_and_steps_are_washed_too_and_only_there():
    f = fa.FAMILIES["civic"]
    got = [washes.over(f, "garden wall", dict(sort="stone", seed=i), *CHAOUEN, i) for i in range(60)]
    blue = [g for g in got if 190 < hue(g.walls[0]) < 230 and g.skin == fa.STUCCO]
    assert 25 < len(blue) < 60
    assert 190 < hue(washes.over(f, "steps", {}, *CHAOUEN, 1).walls[0]) < 230
    assert washes.over(f, "mosque", {}, *CHAOUEN, 1).skin == fa.STUCCO
    for q in (dict(ruins=True), dict(facade_color="#884422")):
        assert washes.over(f, "garden wall", q, *CHAOUEN, 1) is f
    assert washes.over(f, "garden wall", {}, 35.25, -5.26, 1) is f and washes.over(f, "palace", {}, *CHAOUEN, 1) is f
