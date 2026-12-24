"""Walls set out in blocks: flat faces with edges between them, near where they were measured, and the same blocks in the viewer."""

import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from photocopy import blocks

VIEWER = Path(__file__).parents[1] / "viewer"


def wall(x0, side=48, step=1.):
    """A tile of a wavy wall that looks towards z."""
    n = int(side / step) + 1
    x, y = np.meshgrid(x0 + np.arange(n) * step, np.arange(41.), indexing="ij")
    z = 1.4 * np.sin(x / 7) + 1.1 * np.sin(y / 6 + x / 11)
    gx, gy = 1.4 / 7 * np.cos(x / 7) + 1.1 / 11 * np.cos(y / 6 + x / 11), 1.1 / 6 * np.cos(y / 6 + x / 11)
    N = np.stack([-gx, -gy, np.ones_like(x)], -1) / np.sqrt(1 + gx**2 + gy**2)[..., None]
    i = np.arange(n * 41).reshape(n, 41)
    Q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    P = np.stack([x, y, z], -1).reshape(-1, 3).astype(np.float32)
    return P, N.reshape(-1, 3).astype(np.float32), np.ones_like(P), np.ones((len(P), 2), np.float32), Q


@pytest.mark.parametrize("how", [dict(), dict(lie=(-.686, .242, -.686)), dict(level=(.02, .01))])
def test_a_wavy_wall_breaks_into_flat_faces(how):
    was = [wall(0), wall(48)]
    got = blocks.set_out(was, **how)

    def flat(tiles):
        z = tiles[0][0][:, 2].reshape(49, 41)[8:-8, 8:-8]
        return (np.abs(z[2:] + z[:-2] - 2 * z[1:-1])[:, 1:-1] + np.abs(z[:, 2:] + z[:, :-2] - 2 * z[:, 1:-1])[1:-1] < .01).mean()
    assert flat(got) > flat(was) + .2
    moved = np.linalg.norm(got[0][0] - was[0][0], axis=1)
    assert moved.max() < blocks.MOST + 1.2 and np.median(moved) > .1
    # two tiles that meet still do, and light falls on the seam alike
    a, b = (got[k][0].reshape(49, 41, 3)[e] for k, e in ((0, -1), (1, 0)))
    assert np.abs(a - b).max() < .02
    a, b = (got[k][1].reshape(49, 41, 3)[e] for k, e in ((0, -1), (1, 0)))
    assert np.abs(a - b).max() < .02
    assert np.allclose(np.linalg.norm(got[0][1], axis=1), 1, atol=1e-3) and got[0][1][:, 2].mean() > .5


@pytest.mark.skipif(not shutil.which("node") or not (VIEWER / "node_modules/esbuild").is_dir(), reason="needs node and the viewer's packages")
def test_the_viewer_cuts_the_same_blocks(tmp_path):
    p = np.random.default_rng(3).uniform(-900, 900, (400, 3))
    out = tmp_path / "hew.mjs"
    subprocess.run([str(VIEWER / "node_modules/.bin/esbuild"), "src/hew.ts", "--bundle", "--format=esm", "--platform=node", f"--outfile={out}", "--log-level=error"], cwd=VIEWER, check=True)
    (tmp_path / "ask.mjs").write_text("globalThis.self = globalThis; const { Blocks } = await import('./hew.mjs'); const [a, b, p] = JSON.parse(process.argv[2]); const k = new Blocks(a ?? undefined, b ?? undefined); console.log(JSON.stringify(p.map((q) => k.at(...q))));")
    for lie, level in ((None, None), ((-.686, .242, -.686), None), (None, (.02, .01))):
        said = json.loads(subprocess.run(["node", str(tmp_path / "ask.mjs"), json.dumps([lie, level, p.tolist()])], capture_output=True, text=True, check=True).stdout)
        own, d, over = blocks.Blocks(lie, level).at(p)
        assert [q[0] for q in said] == own.tolist() and [q[2] for q in said] == over.tolist()
        assert np.allclose([q[1] for q in said], d, atol=1e-6)


def test_a_rock_in_the_surf_has_flat_faces_and_keeps_its_size():
    from photocopy import upright
    T, Y = np.linspace(0, 2 * np.pi, 129)[:-1], np.arange(-50, -42, .25)
    R = np.full((len(Y), 128), 6.5) * np.sqrt(np.clip(1 - ((Y + 50) / 8) ** 2, 0, 1))[:, None]
    got = upright._faced(Y, R, T, -253.3, -76.5)
    assert (got <= R + 1e-6).all() and .6 < got[0].mean() / R[0].mean() < .98
    assert (got == upright._faced(Y, R, T, -253.3, -76.5)).all()  # the same each time


def test_the_cracks_drawn_near_the_eye_lie_between_the_same_blocks():
    # the shader works out the same whole numbers again for each pixel; here only that nobody changes them in one place alone
    hew, cracks = ((VIEWER / "src" / f).read_text() for f in ("hew.ts", "cracks.ts"))
    for number in ("0x5bf03635", "0x27d4eb2d", "0x165667b1", "0x9e3779b1", "0x2c1b3c6d", "0.76", "0.38", "131", "0.35", "23"):
        assert number in hew and number in cracks, number
    assert "layOut(lie)" in cracks and "layOut(lie, level)" in hew


def test_rock_on_end_has_no_flat_undersides():
    was, lie = [wall(48 * k) for k in range(16)], (.2, .24, .95)

    def down(tiles):
        out = []
        for p, _, _, _, q in tiles:
            p = p.astype(float)
            n = np.cross(p[q[:, 2]] - p[q[:, 0]], p[q[:, 3]] - p[q[:, 1]])
            out.append(n[:, 1] / np.linalg.norm(n, axis=1))
        return np.concatenate(out)
    got = down(blocks.set_out(was, lie=lie))
    assert (got < -blocks.DOWN - .1).sum() == 0
    kept, blocks.DOWN = blocks.DOWN, 9
    try:
        assert (down(blocks.set_out(was, lie=lie)) < -kept - .1).sum() > 400  # there are such, if nothing is done
    finally:
        blocks.DOWN = kept
