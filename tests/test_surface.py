"""What the ground is made of, told from land cover, the picture from the air and the laser."""

import numpy as np

from photocopy import surface


def test_land_covers_lose_their_ten_metre_squares():
    """A bank of grass by a gravel bar, told in squares, with a picture from the air that has the true winding line and a clearing no square knew of."""
    n = 256
    yy, xx = np.mgrid[:n, :n]
    line = 128 + 9 * np.sin(xx / 23)
    true = np.where(yy < line, 30, 60)
    told = np.kron(np.where(np.add.reduceat(np.add.reduceat(true == 30, np.arange(0, n, 8), 0), np.arange(0, n, 8), 1) > 32, 30, 60), np.ones((8, 8), int)).astype(np.uint8)
    seen = np.where((true == 30)[..., None], [.05, .09, .035], [.3, .27, .23]).astype(np.float32)
    got = surface.settled(1.0, told, seen)
    assert (got != true).mean() < .4 * (told != true).mean()
    alone = surface.settled(1.0, told)
    runs = lambda k: np.mean([(np.diff(np.argmax(k == 60, 0)) == 0).mean()])
    assert runs(alone) < .7 * runs(told)  # it wanders where nothing was seen
    seen[60:75, 100:120] = [.3, .27, .23]
    assert (surface.opened(1.0, got, seen)[63:72, 103:117] == 60).all()
    wood = np.full((n, n), 10, np.uint8)
    top = np.zeros((n, n), np.float32)
    top[40:60, 40:60] = 9
    out = surface.opened(1.0, wood, np.broadcast_to(np.float32([.05, .09, .035]), (n, n, 3)), top)
    assert out[50, 50] == 10 and out[150, 150] == 30
