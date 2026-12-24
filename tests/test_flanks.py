"""The sides and backs of houses in rows are of common brick, and only those."""
import numpy as np

from photocopy import facades as fa
from photocopy import facing, flanks


class W:
    place, note = {"cc": "US"}, lambda self, *a: None

    def __init__(self):
        F = np.zeros((2, facing.BUILT), np.float32)
        F[:, :3], F[:, 3], F[:, 7], F[:, 35], F[:, 27], F[:, 29] = (.7, .68, .6), fa.STUCCO, fa.FELT, 1, 2, .8
        rows = np.zeros((7, 16), np.float32)
        rows[:, 5], rows[:, 6] = 4, 3
        #            nothing, front, bare side, side with windows, back; the other house: front, bare side
        rows[:, 0], rows[:, 7], rows[0, 5] = [0, 0, 0, 0, 0, 1, 1], [0, 3, 2, 2, 1, 3, 2], 0
        rows[[2, 6], 6] = 0
        row = np.repeat(np.arange(7), 4)
        self.data = dict(faces=["tenement", "ranch stucco"], buildings=dict(
            facts=F, rows=rows, row=row.astype(np.uint32), kind=np.where(row, 0, 1).astype(np.uint8), building=rows[row, 0].astype(np.uint32),
            spans=[["a", 0, 0, 0, 0, 0, 9, 18, 18], ["b", 0, 0, 9, 0, 0, 20, 8, 12]]))


def test_a_painted_front_has_brick_behind_it(tmp_path):
    w = W()
    facing.dress(w, {}, tmp_path)
    m = w.data["buildings"]
    assert len(m["facts"]) == 3 and list(m["flanks"]) == [0] and len(m["spans"]) == 2
    assert [int(b) for b in m["building"][::4]] == [0, 0, 2, 0, 2, 1, 1] == [int(b) for b in m["rows"][:, 0]]
    mine, bare = m["facts"][0], m["facts"][2]
    assert mine[3] == fa.STUCCO and bare[3] == fa.BRICK and bare[0] > 1.3 * bare[2] and bare[27] == bare[29] == 0
    assert bare[facing.BUILT] > 0 and bare[facing.BUILT] != mine[facing.BUILT]


def test_a_world_packed_again_comes_out_the_same(tmp_path):
    w = W()
    facing.dress(w, {}, tmp_path)
    once = {k: np.array(w.data["buildings"][k]) for k in ("facts", "building", "rows")}
    facing.dress(w, {}, tmp_path)
    assert all(np.array_equal(v, w.data["buildings"][k]) for k, v in once.items())


def test_only_rows_have_them():
    assert flanks.clay("us house", "US", .5) is None and flanks.clay("haussmann", "FR", .5) is None and flanks.clay("london stock", "GB", .2)
