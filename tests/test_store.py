"""A world comes back from disk as it went."""

import pickle

import numpy as np

from photocopy import store


def _world():
    rng = np.random.default_rng(0)
    y, x = np.mgrid[:600, :600]
    land = (40 * np.sin(x / 90) + 25 * np.cos(y / 70)).astype(np.float32)
    return dict(frame=(1.0, 2.0), ground=[land], when=None,
                data=dict(colours=[rng.random((400, 400, 3)).astype(np.float32)], wet={0: land > 20}, trees=np.zeros((0, 8), np.float32), odd=land[::2, ::3], none=None))


def test_there_and_back(tmp_path):
    d = _world()
    store.write(tmp_path / "build.pkl", d)
    e = store.read(tmp_path / "build.pkl")
    assert np.array_equal(d["ground"][0], e["ground"][0]) and np.array_equal(d["data"]["wet"][0], e["data"]["wet"][0]) and np.array_equal(d["data"]["odd"], e["data"]["odd"])
    assert np.abs(d["data"]["colours"][0] - e["data"]["colours"][0]).max() < 1 / 4000
    assert e["data"]["trees"].shape == (0, 8) and e["frame"] == (1.0, 2.0)
    e["ground"][0][0, 0] = 5  # what is read back can be worked on
    assert (tmp_path / "build.pkl").stat().st_size < 0.7 * len(pickle.dumps(d))
    assert not list(tmp_path.glob("*.new"))


def test_a_world_from_before(tmp_path):
    d = _world()
    (tmp_path / "build.pkl").write_bytes(pickle.dumps(d))
    assert np.array_equal(store.read(tmp_path / "build.pkl")["ground"][0], d["ground"][0])
