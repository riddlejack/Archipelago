"""The library of finished trees: whole, small enough, and planted where they belong."""

import gzip
import hashlib
import json
import struct
import subprocess
import sys
from pathlib import Path

import numpy as np
import pytest
import requests

from photocopy import flora, library, trees

ALL = library.assets()
ROOT = Path(__file__).parent.parent


def test_every_entry_is_whole_and_small():
    head = json.loads((library.HOME / "index.json").read_text(encoding="utf-8"))
    assert head["licence"] == "CC0-1.0" and len(ALL) >= 70
    assert {f.name for f in library.HOME.iterdir() if f.is_file()} == {"index.json", "carved.npz"} | {f.name for k in ALL for f in library.files(k).values()}
    for k, a in ALL.items():
        assert a["look"] in trees.NAMES, k
        assert sum(f.stat().st_size for f in library.files(k).values()) < 1_500_000, k
        assert a["scan"] in library.barks(), k
        raw = gzip.decompress(library.files(k)["shape"].read_bytes())
        n = struct.unpack_from("<I", raw)[0]
        head, at = json.loads(raw[4:4 + n]), 4 + n
        for _ in range(head["specimens"]):
            cards, limbs = struct.unpack_from("<2H", raw, at)
            assert 40 < cards <= 2800 and limbs <= 900, k
            at += 8 + cards * 26 + (head["rings"] + limbs * head["lrings"]) * 18
        assert at + 20 * sum(head["units"]) == len(raw), k


def test_no_two_entries_are_the_same_species():
    assert len({a["latin"] for a in ALL.values()}) == len(ALL)


@pytest.mark.parametrize("latin, ident, exact", [("Quercus robur", "quercus-robur", True), ("Quercus petraea", "quercus-robur", False), ("Quercus palustris", "quercus-rubra", False), ("Quercus suber", "quercus-ilex", False), ("Pinus taeda", "pinus-ponderosa", False)])
def test_a_species_without_an_entry_goes_as_its_nearest_kin(latin, ident, exact):
    assert library.stand_in(latin) == (ident, exact)


def test_what_is_like_nothing_here_keeps_its_outline():
    assert library.stand_in("Carnegiea gigantea") is None


def test_most_trees_of_the_flora_have_an_entry():
    lone = {t.latin for f in flora.woods().values() for T in f.values() for t in T if not library.stand_in(t.latin)}
    every = {t.latin for f in flora.woods().values() for T in f.values() for t in T}
    assert len(lone) < .25 * len(every)


def test_every_tree_of_a_famous_citys_streets_has_an_entry_or_a_relation():
    assert not {t.latin for *_, T in flora._cities() for t in T if not library.stand_in(t.latin)}


def test_no_entry_stands_for_everything():
    assert not [k for k, a in ALL.items() for p in a["for"] if len(p.strip("* ")) < 3]


@pytest.mark.parametrize("place, latin", [((48.8584, 2.2945), "Platanus x hispanica"), ((46.61, 8.41), "Picea abies"), ((20.63, -87.07), "Cocos nucifera")])
def test_a_place_gets_its_own_trees(place, latin):
    row = next(r for r in library.belongs(*place) if r["latin"] == latin)
    assert row["exact"] and row["asset"] in ALL


def test_casting_keeps_the_trees_and_holds_only_a_few_kinds():
    rng, here = np.random.default_rng(1), flora.at(48.86, 2.29)
    T = np.column_stack([rng.uniform(-400, 400, (3000, 2)), rng.uniform(1, 25, 3000)])
    kind = rng.choice([trees.OAK, trees.SPRUCE, trees.PINE, trees.COTTONWOOD, trees.LIME, trees.SHRUB], 3000)
    out, held, seen = library.cast(T, kind, here, np.full(3000, 40.), np.zeros(3000), np.full(3000, .5), rng)
    assert len(out) == 3000 and out.max() < len(held) <= library.MOST + library.FEW
    little = {held.index(q) for q in ("salix-cinerea", "corylus-avellana", "crataegus-monogyna", "tilia-cordata-sapling") if q in held} | {-1}
    assert len(little) > 1 and set(out[(T[:, 2] < library.SAPLING) & np.isin(kind, [trees.OAK, trees.LIME, trees.SHRUB])]) <= little  # a grown tree made small has leaves like a moss
    assert (out[(T[:, 2] > 1.2) & (kind == trees.OAK)] >= 0).mean() > .9
    assert (out[(T[:, 2] > 6) & (kind == trees.OAK)] >= 0).mean() > .9
    assert abs(sum(seen.values()) - 1) < .5 and "Tilia x europaea" in seen


def test_a_clipped_cypress_stands_only_where_a_place_asks_for_it():
    clipped, wild = library.to_hand("Cupressus sempervirens clipped"), library.to_hand("Cupressus sempervirens")
    assert clipped == ("cupressus-sempervirens-clipped", True) and wild == ("cupressus-sempervirens", True)
    a = library.assets()[clipped[0]]
    assert not a["for"] and a["h"] < library.BUSH


def test_stone_pines_fork_each_in_their_own_way():
    """Eight ribs out of one point on a straight pole made every one a lollipop: the stoutest limbs leave the trunk at heights of their own."""
    for k in range(3):
        trunk, *limbs = library.read("pinus-pinea", k)["tubes"]
        line = np.asarray(trunk[0])
        arms = [np.asarray(q[0])[0] for q in sorted(limbs, key=lambda q: -np.max(q[1])) if np.linalg.norm(line - np.asarray(q[0])[0], axis=1).min() < .6][:4]
        assert np.ptp([a[1] for a in arms]) > .5
        assert np.hypot(*(line[np.argmin(np.abs(line[:, 1] - 6.5))] - line[0])[[0, 2]]) > .25  # and none stands plumb


@pytest.mark.parametrize("lat, lon, cut", [(48.86, 2.29, True), (37.779, -122.418, True), (40.72, -73.99, False)])
def test_low_planes_are_pollards_where_squares_are_kept_so(lat, lon, cut):
    rng = np.random.default_rng(2)
    T = np.column_stack([rng.uniform(-200, 200, (2000, 2)), rng.choice([7., 18.], 2000)])
    out, held, _ = library.cast(T, np.full(2000, trees.PLANE), flora.at(lat, lon), np.full(2000, 40.), np.zeros(2000), np.ones(2000), rng)
    q = held.index("platanus-hispanica-pollard") if "platanus-hispanica-pollard" in held else -2
    assert ((out[T[:, 2] < 9] == q).mean() > .5) == cut and not (out[T[:, 2] > 9] == q).any()


@pytest.mark.parametrize("lat, lon, look, held", [(67.93, 13.09, trees.SHRUB, "salix-cinerea"), (43.8, -110.56, trees.WILLOW, "salix-cinerea"), (-25.76, 28.23, trees.OLIVE, "dichrostachys-cinerea"), (37.98, 23.73, trees.SHRUB, "pistacia-lentiscus"),
                                                  (51.5, -.1, trees.SHRUB, "corylus-avellana"), (40.77, -73.97, trees.SHRUB, "corylus-avellana"), (43.8, -110.56, trees.SPRUCE, None)])
def test_bushes_and_young_trees_near_the_path_are_models_too(lat, lon, look, held):
    rng = np.random.default_rng(3)
    T = np.column_stack([rng.uniform(-60, 60, (300, 2)), rng.uniform(1.6, 3.5, 300)])
    out, have, _ = library.cast(T, np.full(300, look), flora.at(lat, lon), np.full(300, 40.), np.zeros(300), np.zeros(300), rng)
    assert (out >= 0).mean() > .95 and (held is None or held in have)


def test_a_juniper_three_metres_high_is_one_from_the_library():
    out, held, _ = library.cast(np.array([[5., 5, 3], [9, 5, 1]]), np.full(2, trees.JUNIPER), flora.at(36.0591, -112.1093), np.full(2, 2000.), np.zeros(2), np.zeros(2), np.random.default_rng(1))
    assert held == ["juniperus-osteosperma"] and list(out) == [0, -1]


@pytest.mark.parametrize("lat, lon, town, least, most", [(43.8, -110.55, 0, .03, .15), (43.8, -110.55, 1, 0, 0), (47.56, 13.65, 0, 0, 0)])
def test_dead_conifers_stand_in_the_rockies(lat, lon, town, least, most):
    rng = np.random.default_rng(2)
    T = np.column_stack([rng.uniform(-400, 400, (3000, 2)), rng.uniform(8, 25, 3000)])
    out, held, _ = library.cast(T, np.full(3000, trees.SPRUCE), flora.at(lat, lon), np.full(3000, 2100.), np.zeros(3000), np.full(3000, float(town)), rng)
    share = (out == held.index("pinus-contorta-snag")).mean() if "pinus-contorta-snag" in held else 0
    assert least <= share <= most


def test_an_entry_can_be_taken_elsewhere(tmp_path):
    n = library.glb("quercus-robur", tmp_path / "oak.glb", sprays=500, leaves=20_000)
    raw = (tmp_path / "oak.glb").read_bytes()
    assert raw[:4] == b"glTF" and 40_000 < n < 200_000
    doc = json.loads(raw[20:20 + struct.unpack_from("<I", raw, 12)[0]])
    P = doc["accessors"][doc["meshes"][0]["primitives"][0]["attributes"]["POSITION"]]
    assert -1 < P["min"][1] < 8 and 17 < P["max"][1] < 23


def test_leaves_lie_to_the_light_and_hang():
    """Jack's first complaint of the first trees: leaves that stood on end."""
    for k in ("quercus-robur", "populus-tremuloides", "acer-platanoides"):
        s = library.read(k)
        c, t = s["cards"], s["twigs"][-1]
        M = np.stack([c["breadth"], c["length"], c["depth"]], 2)
        up = np.cross(t["ahead"], t["across"])
        up /= np.linalg.norm(up, axis=1)[:, None]
        ahead = t["ahead"] / np.linalg.norm(t["ahead"], axis=1)[:, None]
        M = M / np.linalg.norm(M, axis=1)[:, None]
        assert np.abs(np.einsum("nij,kj->nki", M, up)[..., 1]).mean() > .5, k  # more flat than on edge
        assert np.einsum("nij,kj->nki", M, ahead)[..., 1].mean() < .15, k  # and their tips no higher than their feet, on the whole


def test_a_low_palm_has_as_wide_a_head_as_a_tall_one():
    k = "borassus-flabellifer"
    T, _ = library.grown(np.array([[0, 0, 6, 2.5], [50, 0, 20, 2.5]], np.float32), np.zeros(2, int), [k], np.ones(2, bool), np.random.default_rng(1))
    assert len(T) == 2 and np.allclose(T[:, 3], 2.5, atol=.01)


def test_a_palms_leaflet_hangs_in_one_piece():
    """It is three pictures end to end, near enough its own length, and its tip is lower than its middle."""
    for k in ("cocos-nucifera", "washingtonia-robusta", "phoenix-canariensis"):
        for t in library.read(k)["twigs"]:
            assert t["still"], k
            foot, end = (v.reshape(-1, 3, 3) for v in (t["foot"], t["foot"] + t["ahead"]))
            assert np.abs(end[:, :2] - foot[:, 1:]).max() < 1e-3, k
            way = t["ahead"].reshape(-1, 3, 3)
            way = way / np.linalg.norm(way, axis=2)[..., None]
            assert (way[:, 0] * way[:, 2]).sum(1).mean() < .995, k  # a date palm's are stiff


def test_wood_thins_from_the_foot_to_the_last_twig():
    for k, a in ALL.items():
        if a.get("dry"):  # a palm
            continue
        (line, r, *_), *limbs = library.read(k)["tubes"]
        assert (np.diff(r[2:]) <= r.max() * .03).all(), k  # (a baobab swells a little on its way up)
        assert max(q[1].max() for q in limbs) < r.max() * 1.4, k  # (of several stems the one that counts as the trunk need not be the stoutest)


def test_a_world_carries_the_trees_it_wears(tmp_path):
    rows, size = library.lend(["quercus-robur", "picea-abies"], tmp_path)
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir()) and len(rows) == 2
    assert all((tmp_path / f).is_file() for r in rows for f in r["files"].values())


def test_a_tree_is_as_wide_as_its_species_and_the_wood_stays_closed():
    rng, held = np.random.default_rng(3), ["pinus-contorta", "quercus-robur"]
    slim = library.assets()["pinus-contorta"]
    wide = 18 * 2 * slim["r"] / slim["h"]
    T = np.tile(np.array([[0, 0, 18, wide]], np.float32), (300, 1))  # one crown the laser saw, twice as wide as a lodgepole's
    T[:, 0] = np.arange(300) * 20
    cast = np.r_[np.zeros(100, int), np.ones(100, int), np.full(100, -1)]
    P, i = library.grown(T, cast, held, np.ones(300, bool), rng)
    assert (i[:300] == np.arange(300)).all() and (cast[i[300:]] == 0).all()  # only the slender ones share theirs
    assert np.allclose(P[:100, 3] / P[:100, 2], slim["r"] / slim["h"] * 1.25)
    assert (P[100:200, 3] >= T[100:200, 3]).all() and (P[200:300] == T[200:]).all()
    assert len(P) - 300 >= 200 and np.hypot(P[300:, 0] - T[i[300:], 0], P[300:, 1]).max() <= wide + 1e-3


# ---------------------------------------------------------------------------------------- shrubs and great herbs

def test_every_shrub_is_whole_and_small():
    from PIL import Image
    here = library.HOME / "brush"
    assert {f.name for f in here.iterdir()} == {"brush.json"} | {f"{k}.webp" for k in library.brush()}
    for k, a in library.brush().items():
        assert a["body"] in ("shrub", "broadshrub", "sclero", "great", "sage", "rabbitbrush", "dwarf", "saltbush", "cushion", "creosote", "protea", "gorse", "broom", "krummholz", "lavender", "fern", "bracken"), k
        im = Image.open(here / f"{k}.webp")
        n = im.height // 2
        assert im.mode == "RGBA" and im.width == n * (3 if "bloom" in a else 2) and a["size"] == (here / f"{k}.webp").stat().st_size < 130_000, k
        p = np.asarray(im, float)
        for j in range(2):  # as light on the whole as what it stands in for, so that a species keeps the colour its table says
            c, leaf = p[:n, j * n:j * n + n], p[:n, j * n:j * n + n, 3] > 127
            assert .15 < leaf.mean() < .85 and .36 < c[leaf][:, :3].mean() / 255 < .43, k


@pytest.mark.parametrize("latin, form, ident", [("Corylus avellana", "broadshrub", "corylus-avellana"), ("Rosa rugosa", "shrub", "rosa-canina"), ("Rhododendron simsii", "shrub", "rhododendron-kaempferi"),
                                                ("Rhododendron maximum", "broadshrub", "rhododendron-ponticum"), ("Musa balbisiana", "broad", "musa-acuminata"), ("Rhus glabra", "broad", "rhus-typhina"),
                                                ("Artemisia tridentata", "sage", "artemisia-tridentata"), ("Artemisia filifolia", "rabbitbrush", "ericameria-nauseosa"), ("Salix phylicifolia", "shrub", "salix-boothii"), ("Juniperus sabina", "krummholz", "juniperus-communis"), ("Juniperus phoenicea", "sclero", "juniperus-phoenicea"), ("Dryopteris affinis", "fern", "dryopteris-filix-mas"), ("Rubus fruticosus", "twigs", None), ("Nobody knowsii", "shrub", None), ("Symphoricarpos occidentalis", "shrub", None), ("Betula pubescens", "shrub", None)])
def test_a_shrub_wears_its_own_twigs_or_its_kins(latin, form, ident):
    assert library.twigs(latin, form) == ident


def test_shrubs_travel_with_the_world(tmp_path):
    rows, size = library.lend_twigs(["rosa-canina", "pistacia-lentiscus", "rosa-canina"], tmp_path)
    assert sorted(f.name for f in tmp_path.iterdir()) == ["brush_pistacia-lentiscus.webp", "brush_rosa-canina.webp"]
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir())
    assert rows["rosa-canina"]["bloom"]["share"] > 0 and "bloom" not in rows["pistacia-lentiscus"]


def test_every_hedge_a_gardener_plants_has_a_face(tmp_path):
    from photocopy import garden
    worn = {k[1]: library.face(k[1]) for where, row in garden.HEDGES.items() if where != "north" for k in row}  # (nobody clips those of the north square)
    assert all(worn.values()) and worn["Buxus sempervirens"] == "buxus-sempervirens" and worn["Hibiscus × rosa-sinensis"] == "hibiscus-x-rosa-sinensis"
    assert library.face("Nobody knowsii") is None
    rows, size = library.lend_faces(list(worn.values()), tmp_path)
    assert size == sum(f.stat().st_size for f in tmp_path.iterdir()) and all((tmp_path / r["file"]).is_file() and .1 < r["across"] < .5 for r in rows.values())


def test_no_tree_stands_above_what_its_kind_grows_to():
    T = np.array([[0, 0, 60, 8], [5, 0, 60, 8], [9, 0, 9, 3]], np.float32)
    k = np.zeros(3, int)
    got = trees.no_taller(T, k, 1.0, np.array([1., 0, 1]), np.random.default_rng(1))
    usual = trees.SHAPE[0, 0]
    assert got[0, 2] <= usual and got[1, 2] <= usual * 1.75 and np.array_equal(got[2], T[2])
    assert got[0, 3] <= got[0, 2] * trees.SHAPE[0, 1] * 1.36


def test_a_redwood_keeps_the_height_the_laser_gave_it():
    grove, near = library.giants(flora.at(36.5647, -118.7727), 1950), library.giants(flora.at(37.3, -119.3), 1800)
    spruce = trees.NAMES.index("spruce")
    assert grove[spruce] > 60 > near[spruce]  # sequoias in their groves, and firs between them
    T = np.array([[0, 0, 78, 9]] * 50, np.float32)
    rng = np.random.default_rng(1)
    assert (trees.no_taller(T, np.full(50, spruce), .9, np.zeros(50), rng, grove)[:, 2] == 78).all()
    assert (trees.no_taller(T, np.full(50, spruce), .9, np.zeros(50), rng, near)[:, 2] < 60).all()


def test_no_trunk_stands_in_the_crown_of_a_tree_as_tall():
    rng = np.random.default_rng(4)
    n = 900
    h = rng.uniform(9, 22, n)
    T = np.column_stack([rng.uniform(-70, 70, (n, 2)), h, h * rng.uniform(.14, .3, n)]).astype(np.float32)
    kind = np.full(n, trees.OAK)
    alone = np.ones(n, bool)
    alone[5] = False  # a grove far off keeps its place

    def inside(T):
        d = np.hypot(*(T[:, None, :2] - T[None, :, :2]).transpose(2, 0, 1))
        peers = np.minimum.outer(T[:, 2], T[:, 2]) > .5 * np.maximum.outer(T[:, 2], T[:, 2])
        return (np.triu(peers & (d < np.maximum.outer(T[:, 3], T[:, 3])), 1)).sum()

    out = trees.elbow_room(T, kind, alone)
    left = out[:, 3] > 0
    assert inside(out[left & alone]) < .08 * inside(T[alone])
    assert left.mean() > .6
    assert np.array_equal(out[5], T[5]) and np.array_equal(out[:, 2], T[:, 2])
    assert np.hypot(*(out[:, :2] - T[:, :2]).T).max() < 1.7


@pytest.mark.parametrize("recipe", ["stone", "masonry", "loose", "growth"])
def test_every_recipe_still_loads(recipe):
    # they borrow from each other, and nothing else here runs them
    done = subprocess.run([sys.executable, "-c", f"import {recipe}"], cwd=ROOT / "library" / "make", capture_output=True, text=True)
    assert done.returncode == 0, done.stderr


def test_a_limb_leaves_the_trunk_as_one_skin():
    y, turn = np.linspace(0, 6, 40), np.linspace(0, 2 * np.pi, 65)
    line, S, W = np.column_stack([y * 0, y, y * 0]), np.tile([1., 0, 0], (40, 1)), np.tile([0., 0, 1], (40, 1))
    bole = (line, S, W, np.full((40, 65), .5), y)
    x = np.linspace(0, 1.5, 60)
    ring = np.repeat((np.cos(turn)[:, None] * [0, 1, 0] + np.sin(turn)[:, None] * [0, 0, 1])[None], 60, 0)
    pos = np.column_stack([x, x * 0 + 3, x * 0])[:, None] + ring * .2
    p, n, near = library._fillet(bole, pos, ring, ring, np.full(60, .2))
    out = np.hypot(p[..., 0], p[..., 2]) - .5
    skin = np.abs(out) < .015  # where the two meet
    way = p * [1, 0, 1] / np.maximum(np.linalg.norm(p * [1, 0, 1], axis=2, keepdims=True), 1e-9)
    assert skin.sum() > 40 and ((n * way).sum(2)[skin] > .9).all()  # one light on both
    assert np.allclose(p[x > .8], pos[x > .8]) and near[0].min() == 1  # and further out it is as it was
    wide = np.abs(p[skin][:, 1] - 3).max()
    assert .3 < wide < .45

    lean = .5  # and out of a trunk that narrows fast, whose bark faces up
    bole = (line, S, W, np.repeat((2 - lean * (y - 3))[:, None], 65, 1), y)
    pos[..., 0] += 1.5
    p, n, near = library._fillet(bole, pos, ring, ring, np.full(60, .2))
    way = p * [1, 0, 1] / np.linalg.norm(p * [1, 0, 1], axis=2, keepdims=True)
    skin = np.abs(np.hypot(p[..., 0], p[..., 2]) - 2 + lean * (p[..., 1] - 3)) < .015
    assert skin.sum() > 40 and ((n * (way + [0, lean, 0])).sum(2)[skin] > .7 * np.hypot(1, lean)).all()


def test_in_the_exports_too_a_limb_leaves_the_trunk_as_one_skin():
    from photocopy import grove
    def tube(line, thick, along, side):
        n = len(line)
        return dict(line=line, thick=np.full(n, thick), along=np.tile(along, (n, 1)), side=np.tile(side, (n, 1)), run=np.linspace(0, np.linalg.norm(line[-1] - line[0]), n), turns=1.)
    y, x = np.linspace(0, 6, 30)[:, None], np.linspace(0, 2, 21)[:, None]
    S = dict(flute=0, foot=.5, tubes=[tube(y * [0, 1, 0], .5, [0, 1., 0], [1., 0, 0]), tube(x * [1, 0, 0] + [0, 3, 0], .2, [1., 0, 0], [0, 1., 0])])
    for sides, met in ((40, True), (6, False)):  # near by, and not where nobody can see it
        P, N, U, T = grove._tubes(S, 5, sides, 1, 2.0)
        assert len(P) == len(N) == len(U) and T.max() < len(P) and np.allclose(np.linalg.norm(N, axis=1), 1, atol=1e-3)
        limb = np.arange(len(P)) >= 30 * (sides + 1)
        skin = limb & (np.abs(np.hypot(P[:, 0], P[:, 2]) - .5) < .02)
        assert (skin.sum() > 15 and (P[skin] * N[skin] * [1, 0, 1]).sum(1).min() > .4) == met


@pytest.fixture
def away(tmp_path, monkeypatch):
    """The library with its oak kept somewhere else, and what is asked for there."""
    from photocopy import net
    index = json.loads((library.HOME / "index.json").read_text(encoding="utf-8"))
    there = {f.name: f.read_bytes() for f in library.files("quercus-robur").values()}
    index["away"], index["assets"]["quercus-robur"]["sums"] = "https://trees.example/", {k: hashlib.sha256(there[f.name]).hexdigest() for k, f in library.files("quercus-robur").items()}
    home = tmp_path / "library"
    home.mkdir()
    for f in library.HOME.iterdir():
        if f.name not in there and f.name != "index.json":
            (home / f.name).symlink_to(f)
    (home / "index.json").write_text(json.dumps(index), encoding="utf-8")
    asked = []

    class Session:
        def get(self, url, **_):
            asked.append(url)
            raw = there.get(url.split("/")[-1].split("?")[0])
            r = requests.Response()
            r.status_code, r._content = (200, raw) if raw else (404, b"")
            return r
    monkeypatch.setattr(library, "HOME", home), monkeypatch.setattr(net, "CACHE", tmp_path / "cache"), monkeypatch.setattr(net, "session", Session)
    for f in (library._index, library.stand_in):
        f.cache_clear()
    yield there, asked
    monkeypatch.undo()
    for f in (library._index, library.stand_in):
        f.cache_clear()


def _an_oakwood():
    n, place = 300, flora.at(51.2, .3)
    rng = np.random.default_rng(1)
    T = np.column_stack([rng.uniform(-90, 90, (n, 2)), np.full(n, 18.0)])
    return library.cast(T, np.full(n, trees.NAMES.index("oak")), place, np.zeros(n), np.zeros(n), np.zeros(n), rng)


def test_a_tree_kept_elsewhere_is_fetched_once(away):
    there, asked = away
    _, held, _ = _an_oakwood()
    assert "quercus-robur" in held and len(asked) == 3
    assert library.read("quercus-robur")["cards"] and len(asked) == 3
    assert {f.read_bytes() for f in library.files("quercus-robur").values()} == set(there.values())


@pytest.mark.parametrize("fault", ["gone", "tampered"])
def test_a_tree_that_cannot_be_had_goes_as_its_kin(away, fault):
    there, _ = away
    for k in list(there):
        if fault == "gone":
            del there[k]
        else:
            there[k] = b"something else"
    out, held, _ = _an_oakwood()
    assert held and "quercus-robur" not in held and (out >= 0).all()
    got = library.to_hand("Quercus petraea")
    assert got is None or got[0] != "quercus-robur"


def test_a_tree_shut_in_by_others_is_a_tall_narrow_one():
    r = np.random.default_rng(1)
    at = np.stack(np.meshgrid(np.arange(20) * 6.0, np.arange(20) * 6.0), -1).reshape(-1, 2)
    wood = np.column_stack([at + r.normal(0, 1, at.shape), r.uniform(14, 20, 400), np.full(400, 3.0)])
    lone = np.column_stack([at[:100] * 7 + 2000, np.full(100, 16.0), np.full(100, 4.0)])
    shut = library.crowded(np.vstack([wood, lone]))
    inside = ((at > 20) & (at < 94)).all(1)
    assert shut[:400][inside].mean() > 0.9 and not shut[400:].any()
    assert not library.crowded(wood[:3]).any() and not library.crowded(wood[:, :3]).any()
    for open_, dense in library.CROWDED.items():
        a, b = (library.assets()[library.stand_in(k)[0]] for k in (open_, dense))
        assert b["latin"] == dense and b["r"] / b["h"] < 0.8 * a["r"] / a["h"] and b["base"] > a["base"] + 0.1


def test_no_tree_among_houses_has_grown_shut_in():
    """In Naperville a ball of leaves stood on a bare pole between the lawns."""
    r = np.random.default_rng(2)
    at = np.stack(np.meshgrid(np.arange(30) * 6.0, np.arange(30) * 6.0), -1).reshape(-1, 2)
    T = np.column_stack([at + r.normal(0, 1, at.shape), r.uniform(14, 20, 900), np.full(900, 3.5)])
    for town in (0.0, 1.0):
        out, held, _ = library.cast(T, np.full(900, trees.OAK), flora.at(41.77, -88.15), np.full(900, 210.), np.zeros(900), np.full(900, town), np.random.default_rng(1))
        shut = [i for i, k in enumerate(held) if k.endswith("-crowded")]
        assert np.isin(out, shut).any() == (not town)
