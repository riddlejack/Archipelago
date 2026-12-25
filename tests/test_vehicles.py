"""The finished vehicles in viewer/public/vehicles measured against what cars of their class measure (library/make/vehicles_classes.py): a car a
hand too long, or with its tyres outside its wings, is wrong to anybody who has seen one."""
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np
import pytest
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "library" / "make"))
from vehicles_classes import CLASSES, NEAR  # noqa: E402
from vehicles_mats import MATS  # noqa: E402

KIT = ROOT / "viewer" / "public" / "vehicles"
SKIN = [MATS.index(m) for m in ("paint", "paint2", "plastic", "chrome", "gloss")]


def read(name, lod=2):
    """What is said of a design, and one level of it: points, materials, triangles, normals. The left half only."""
    raw = gzip.decompress((KIT / f"{name}.bin").read_bytes())
    n = struct.unpack("<I", raw[:4])[0]
    h, o, P, K, T, N, at = json.loads(raw[4:4 + n]), 4 + n, [], [], [], [], 0
    for k in h["blocks"]:
        if k["lod"] != lod:
            continue
        v = k["verts"]
        P.append(np.cumsum(np.frombuffer(raw, "<i2", v * 3, o + k["pos"]).reshape(3, v).astype(int), 1).T / h["unit"])
        a = np.cumsum(np.frombuffer(raw, "<i2", v * 2, o + k["nor"]).reshape(2, v).astype(int), 1).T / 2047
        q = 1 - np.abs(a).sum(1); a = a - np.where(a >= 0, 1, -1) * np.maximum(-q, 0)[:, None]
        N.append(np.c_[a, q])
        K.append(np.frombuffer(raw, np.uint8, v, o + k["mat"]))
        T.append(np.cumsum(np.frombuffer(raw, "<i4" if k["wide"] else "<i2", k["tris"] * 3, o + k["idx"]).astype(int)).reshape(-1, 3) + at)
        at += v
    return h, *(np.concatenate(x) for x in (P, K, T, N))


@pytest.fixture(scope="module", params=list(CLASSES))
def car(request):
    h, p, k, t, n = read(request.param)
    return request.param, h, p[np.isin(k, SKIN)], CLASSES[request.param]


def _half(p):
    """Half the width of the body, below its mirrors."""
    return p[(p[:, 1] > .45) & (p[:, 1] < .72), 0].max()


def test_measures(car):
    name, h, p, (long, wide, high, base, tyre, track, sill) = car
    front, rear = max(h["axles"]), min(h["axles"])
    between = (p[:, 2] < front - h["wheelR"] - .15) & (p[:, 2] > rear + h["wheelR"] + .15) & (p[:, 0] > _half(p) - .16)
    has = dict(long=np.ptp(p[:, 2]), wide=2 * _half(p), high=h["high"], base=front - rear, tyre=2 * h["wheelR"], track=2 * h["wheelX"] - h["wheelW"], sill=p[between, 1].min())
    off = {q: (round(float(has[q]), 3), w) for q, w in dict(long=long, wide=wide, high=high, base=base, tyre=tyre, track=track, sill=sill).items() if abs(has[q] - w) > NEAR[q]}
    assert not off, f"{name}: {off}"


def test_wheels_stand_in_their_arches(car):
    name, h, p, _ = car
    r = h["wheelR"]
    for z in h["axles"]:
        d, a = np.hypot(p[:, 2] - z, p[:, 1] - r), np.degrees(np.arctan2(p[:, 1] - r, np.abs(p[:, 2] - z)))
        out = p[:, 0] > h["wheelX"] - .06
        edge = d[out & (a > 20) & (d < r + .3)]
        assert .02 < edge.min() - r < .075, (name, "arch gap", edge.min() - r)
        lip = p[out & (a > 20) & (d < r + .12), 0].max()
        assert .0 < lip - h["wheelX"] < .08, (name, "tyre inside the wing by", lip - h["wheelX"])


def test_bumpers(car):
    """Their lower edges cover the wheels to well under the hub, and they are no wider than the body."""
    name, h, p, c = car
    r, w = h["wheelR"], _half(p)
    for z, s in ((max(h["axles"]), 1), (min(h["axles"]), -1)):
        end = p[(p[:, 2] - z) * s > r + .12]
        low = end[end[:, 0] > w * .6, 1].min()
        assert low < c[-1] + .10, (name, "bumper's lower edge", low)
        assert low > .12, (name, "drags", low)
        ends = end[(end[:, 2] - z) * s > .8 * ((end[:, 2] - z) * s).max()]
        assert ends[ends[:, 1] < .7, 0].max() < w + .005, (name, "bumper wider than the body")


def test_streets_have_a_choice():
    """Of the kinds a street of today is full of there are enough new designs that neighbours need not be twins; each has its row of measures."""
    index = json.loads((KIT / "index.json").read_text())
    for kind, least in dict(sedan=5, suv_small=5, suv=4, hatch=3, van=3, minivan=2, pickup=2).items():
        own = [n for n, d in index.items() if d.get("kind") == kind and d["year"] > 2010]
        assert len(own) >= least, (kind, own)
        assert not [n for n in own if n not in CLASSES and n != "van"]


@pytest.mark.parametrize("name, cc, kind, long, wide, high", [("jeepney", "PH", "minibus", 6.65, 1.95, 2.25), ("danfo", "NG", "minibus", 4.75, 1.9, 1.94), ("tricycle", "PH", "rickshaw", 2.3, 1.9, 1.9)])
def test_what_one_knows_a_country_by(name, cc, kind, long, wide, high):
    """The country's own is told as its own, stands on the ground with its middle in the middle, and is as big as the page keeps free for it (SIZE and OWN in vehicles.ts)."""
    h, p, k, *_ = read(name)
    assert h["where"] == cc and h["kind"] == kind and h["till"] > 2000
    q = p[~np.isin(k, [MATS.index(m) for m in ("mirror", "chrome", "gloss", "plastic")])]
    whole = all(not b["half"] for b in h["blocks"])
    across = (q[:, 0].max(), -q[:, 0].min()) if whole else (q[:, 0].max(),) * 2
    assert abs(np.ptp(p[:, 2]) - long) < .25 and abs(sum(across) - wide) < .25 and abs(q[:, 1].max() - high) < .2, (np.ptp(p[:, 2]), across, q[:, 1].max())
    assert abs(across[0] - across[1]) < .2 and p[:, 1].min() > .05
    ts = (ROOT / "viewer" / "src" / "vehicles.ts").read_text()
    assert f"{kind}: [{long:g}, {wide:g}]" in ts.split("OWN:")[1].split("\n")[0]
    for x, z in h.get("rolls", []):  # each of its wheels under it, not beside it
        assert -across[1] - .01 < x < across[0] + .05 and h["zr"] < z < h["zf"]


def test_no_triangles_that_say_nothing():
    """Every design has been through library/make/vehicles_lighter.mjs, which each block then says."""
    heavy = [f.stem for f in sorted(KIT.glob("*.bin")) if not all(k.get("was") for k in read(f.stem)[0]["blocks"])]
    assert not heavy, f"node library/make/vehicles_lighter.mjs {' '.join(heavy)}"


@pytest.mark.parametrize("name", [f.stem for f in sorted(KIT.glob("w_*.bin"))])
def test_tyres_are_round(name):
    """No flat on the tread that shows: between two corners it lies less than three millimetres inside the circle."""
    for lod, most in ((2, .001), (1, .003)):
        h, p, k, *_ = read(name, lod)
        q = p[k == MATS.index("rubber")]
        a = np.sort(np.arctan2(q[:, 2], q[:, 1])[np.hypot(q[:, 1], q[:, 2]) > h["radius"] - .0015])
        step = np.diff(np.r_[a, a[0] + 2 * np.pi]).max()
        assert h["radius"] * (1 - np.cos(step / 2)) < most, (name, lod, np.degrees(step))


def test_paint_mirrors_without_facets(car):
    """What paint mirrors runs evenly over it only if the normals it is drawn with are those of its shape: over nine tenths of the skin a triangle
    faces within a few degrees of where its corners say it does."""
    name = car[0]
    for lod, most in ((2, 4.0), (1, 7.0)):
        _, p, k, t, n = read(name, lod)
        t = t[k[t[:, 0]] == 0]
        f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); a = np.linalg.norm(f, axis=1)
        t, f, a = t[a > 2e-4], f[a > 2e-4], a[a > 2e-4]
        n = n / np.linalg.norm(n, axis=1, keepdims=True); m = n[t].sum(1); m /= np.linalg.norm(m, axis=1, keepdims=True)
        off = np.degrees(np.arccos(np.clip(np.einsum("ij,ij->i", m, f / a[:, None]), -1, 1))); o = np.argsort(off)
        worst = off[o][np.searchsorted(np.cumsum(a[o]) / a.sum(), .9)]
        assert worst < most, (name, lod, round(float(worst), 1))


def test_nothing_in_a_lamp_comes_through_its_glass(car):
    """Bowls and bulbs stay behind the clear cover, also where the wing turns away sharply: once they hung out of 48 designs, up to 4 cm."""
    _, p, k, t, n = read(car[0])
    clear = t[np.isin(t[:, 0], np.flatnonzero(k == MATS.index("lens")))]
    if not len(clear):
        return
    parts = [(1 - a - b, a, b) for a in np.linspace(0, 1, 7) for b in np.linspace(0, 1 - a, max(1, round((1 - a) * 6) + 1))]
    q, out = (np.concatenate([sum(x[clear[:, i]] * w for i, w in enumerate(ws)) for ws in parts]) for x in (p, n))
    out /= np.linalg.norm(out, axis=1)[:, None] + 1e-9
    r = p[np.isin(k, [MATS.index("reflector"), MATS.index("beam")])]
    d, i = cKDTree(q).query(r) if len(r) else (np.zeros(0), np.zeros(0, int))
    over = ((r - q[i]) * out[i]).sum(1)[d < .12]
    assert not len(over) or over.max() < .01, (car[0], "a lamp's inside stands out by", round(float(over.max()), 3))
