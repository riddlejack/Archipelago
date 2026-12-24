"""Street gables of the Low Countries (photocopy/gevels.py)."""
import numpy as np
import pytest
import shapely

from photocopy import buildings as B, facades as fa, gevels

KINDS = (B.WALL, B.BLANK, B.TRIM, B.TIMBER, B.IRON)


def house(name="canal house", wide=5.6, seed=7, cc="low"):
    family = fa.settle(next(f for f in fa.FAMILIES.values() if f.name == name), seed)
    R = B.rings(shapely.box(0, -14, wide, 0))[0]
    way = np.roll(R, -1, 0) - R
    edges = [[B.FRONT if x > 1 else B.BACK if x < -1 else B.SIDE, -1e9 if x else 9.0, 0, 0, 12.0 if x else 0] for x, _ in way]
    return B.Job(shapely.box(0, -14, wide, 0), -.1, 0.0, 12.0, 0, None, None, B.replace(family, pitched=1.0, gable=1.0), seed, True, {"id": "x"}, edges=np.array(edges, float), where=cc)


@pytest.mark.parametrize("kind", ["neck", "bell", "spout", "step"])
@pytest.mark.parametrize("L", [3.6, 5.6, 9.0])
def test_a_gable_hides_the_roof_and_faces_outward(kind, L):
    M, ts, ys = B.Mesh(), [0.0, .5, 1.0], [12.0, 12.0 + .6 * L, 12.0]
    gevels.build(M, kind, (0.0, 0.0), (1.0, 0.0), L, 0.0, ts, ys, 0, KINDS, True)
    line = gevels.outline(kind, L, ts, ys)
    assert line[0][0] == 0 and line[-1][0] == pytest.approx(L) and all(b[0] >= a[0] - 1e-9 for a, b in zip(line, line[1:]))
    assert all(y >= np.interp(s, [0, L / 2, L], ys) - 1e-6 for s, y in line)
    P, N, T = np.array(M.P, float), np.array(M.N, float), np.array(M.T)
    turned = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    assert ((turned * N[T].mean(1)).sum(1) > -1e-6).all()
    assert P[:, 1].max() < ys[1] + 1.8 and len(T) < 1200


def test_most_canal_houses_have_one_and_each_keeps_its_own():
    tall = [B.build_one(house(seed=s)) for s in range(12)]
    assert sum(len(r[0]) > 700 for r in tall) >= 7
    a, b = B.build_one(house(seed=3)), B.build_one(house(seed=3))
    assert np.array_equal(a[0], b[0])


def test_a_place_can_say_which():
    j = house("london stock")
    for kind in ("step", "bell", "plain"):
        said = B.replace(j, tags={"told": {"gable": kind}})
        assert gevels.wanted(said, [0, .5, 1], [12, 16, 12], 5.6, True, np.random.default_rng(1)) == ("" if kind == "plain" else kind)


def test_other_houses_have_none():
    j = house()
    assert not gevels.wanted(B.replace(j, near=False), [0, .5, 1], [12, 16, 12], 5.6, True, np.random.default_rng(1))
    assert not gevels.wanted(j, [0, 1], [12, 12], 5.6, True, np.random.default_rng(1))
    assert not gevels.wanted(j, [0, .5, 1], [12, 16, 12], 5.6, False, np.random.default_rng(1))
