import os
import pickle
import socket
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).parent))
import place  # noqa: E402


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    """No test may reach out: one that needs a download is testing somebody else's server."""
    real = socket.socket.connect

    def connect(self, address):
        if self.family == getattr(socket, "AF_UNIX", None) or (isinstance(address, tuple) and address[0] in ("127.0.0.1", "localhost", "::1")):
            return real(self, address)
        raise AssertionError(f"a test tried to reach {address}")
    monkeypatch.setattr(socket.socket, "connect", connect)


@pytest.fixture(scope="session")
def world(tmp_path_factory):
    """The valley. It takes longer to build than any test takes, so where several processes share the tests (pytest -n), one builds it for all."""
    if "PYTEST_XDIST_WORKER" not in os.environ:
        return place.world()
    at = tmp_path_factory.getbasetemp().parent / "valley.pickle"
    with open(at.with_suffix(".lock"), "w") as lock:
        if os.name == "nt":
            import msvcrt
            while not at.exists():
                try:
                    msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)  # (it gives up after ten seconds)
                    break
                except OSError:
                    pass
        else:
            import fcntl
            fcntl.flock(lock, fcntl.LOCK_EX)
        if at.exists():
            return pickle.loads(at.read_bytes())
        made = place.world()
        (half := at.with_suffix(".half")).write_bytes(pickle.dumps(made))
        half.replace(at)
        return made


@pytest.fixture(scope="session")
def camera(world):
    return place.shot(world)


@pytest.fixture(scope="session")
def picture(world, camera):
    return place.photograph(world, camera)


@pytest.fixture(scope="session")
def bundle(world, camera, picture, tmp_path_factory):
    """The valley as a finished world folder, with its photo in it under a name that gives somebody away."""
    from PIL import Image

    from photocopy import bundle as B
    from photocopy import people, shots
    from photocopy.__main__ import save
    from photocopy.solve import Fit
    out = tmp_path_factory.mktemp("worlds") / "grandmas-house"
    B.write(world, out, "Testdorf")
    save(world, out)
    d = shots.embed(out, Image.fromarray(picture), Fit(camera, "pins", rms_px=0.1), "anna-at-grandmas", title="A view", when=place.WHEN.isoformat())
    somebody = np.zeros(picture.shape[:2], np.float32)
    somebody[420:, 500:620] = 1
    people.cut(Image.fromarray(picture), somebody).save(out / "photo-anna-at-grandmas-people.webp", quality=88)
    d["people"] = dict(file="photo-anna-at-grandmas-people.webp", distance=2.4)
    place.put_photos(out, [d])
    return out
