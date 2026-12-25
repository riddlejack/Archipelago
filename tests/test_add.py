"""A photo goes through every step of `add`, whether its camera was found or not. What the two networks would say is taken from the world that the picture was painted from."""
import json
import shutil
from datetime import datetime, timezone

import cv2
import numpy as np
import pytest
from PIL import Image

import place
from photocopy import __main__ as command
from photocopy import net, parts, people, solve, unfold

AUTUMN = datetime(2024, 10, 5, 10, 0, tzinfo=timezone.utc)


@pytest.fixture(scope="module")
def seen(world, camera):
    """How far off each thing in the picture is, and what it is, on the grid the network for depth would answer with."""
    cam = camera.scaled(588)
    P, far = place.trace(world, cam)
    shape = int(cam.height), int(cam.width)
    far, sky = far.reshape(shape), ~np.isfinite(far).reshape(shape)
    near = np.where(sky, 0, 1 / np.where(sky, 1, far)).astype(np.float32)
    kind = np.where(sky, parts.SKY, np.where(far > 60, parts.HILL, parts.GRASS))
    kind[(far > 8) & (far < 60) & ~sky & (np.indices(shape)[1] % 90 < 20)] = parts.TREE
    return near, np.eye(14, dtype=np.float32)[kind]


def put(bundle, tmp_path, picture, monkeypatch, answers):
    """The valley in October, with one more photo in it; `answers` stand in for the networks, None for a machine that cannot fetch them."""
    out, shot = tmp_path / "valley", tmp_path / "shot.jpg"
    shutil.copytree(bundle, out)
    exif = Image.Exif()
    exif.get_ifd(0x8769)[0x9003] = AUTUMN.strftime("%Y:%m:%d %H:%M:%S")
    exif.get_ifd(0x8769)[0x9011] = "+00:00"
    Image.fromarray(picture).save(shot, quality=95, exif=exif)

    def refused(*_, **__):
        raise net.Unavailable("no network")
    if answers is None:
        for module, name in ((people, "find"), (unfold, "nearness"), (parts, "likely")):
            monkeypatch.setattr(module, name, refused)
    else:
        near, likely = answers
        fit = lambda v, image: cv2.resize(v, (round(588 * image.shape[1] / image.shape[0] / 1.5 / 14) * 14, 392))
        monkeypatch.setattr(people, "find", lambda image: (np.zeros(image.shape[:2], np.float32), None))
        monkeypatch.setattr(unfold, "nearness", lambda image: fit(near, image))
        monkeypatch.setattr(parts, "likely", lambda image, close=True: np.dstack([fit(likely[..., i], image) for i in range(14)]))
    stored = command.load

    def load(folder):
        w = stored(folder)
        w.when = AUTUMN
        return w
    monkeypatch.setattr(command, "load", load)
    command.main(["add", str(out), str(shot)])
    doc = json.loads((out / "world.json").read_text())
    return next(p for p in doc["photos"] if p["file"] == "photo-shot.webp"), out


@pytest.mark.parametrize("sure", ["high", "low"])
@pytest.mark.parametrize("networks", [True, False])
def test_a_photo_is_in_the_world_whatever_came_of_it(bundle, tmp_path, picture, camera, seen, monkeypatch, sure, networks):
    found = solve.solve

    def told(w, image, **k):  # the camera is known here: finding it is what test_solve looks after
        f = found(w, image, **{**k, "pins": [], "tilt": camera.pitch, "roll": camera.roll, "bearing": camera.yaw, "vfov": camera.vfov, "fov_known": True})
        f.camera, f.method = camera, "pins"
        f.rms_px, f.points = (0.5, 6) if sure == "high" else (40.0, 3)
        return f
    monkeypatch.setattr(solve, "solve", told)
    photo, out = put(bundle, tmp_path, picture, monkeypatch, seen if networks else None)
    assert photo["fit"]["confidence"] == sure
    assert (out / photo["file"]).is_file() and (out / "check-shot.jpg").is_file()
    assert ("unfold" in photo) == (networks and sure == "high")
