"""The library of finished plants (photocopy/library/, made by library/make): what is in it, which of it belongs in a place,
and which tree of a world wears which.

A world picks trees by what really grows there (flora.py), first by outline (trees.species) and here by name. A species with
an entry of its own gets it. One without is planted as its nearest kin, by the patterns each entry lists; and where there is
no kin either, the viewer grows it from its outline, as it did for all of them once.
"""

from __future__ import annotations

import functools
import hashlib
import json
import os
import re
from fnmatch import fnmatchcase
from pathlib import Path

import numpy as np
from . import nd as ndimage
from scipy.spatial import cKDTree

from . import flora, net, trees

HOME = Path(__file__).with_name("library")
PARTS = dict(shape=".bin.gz", image=".webp", facts=".n.webp")
MOST, FEW, LEAST = 12, 3, .012  # grown trees a world may hold, bushes and young trees besides, and the least share of what is in sight that earns one its place
SAPLING = 4.0  # what is lower isn't a grown tree made small, which would have leaves like a moss, but a bush or a tree in its first years (SMALL)


# What people plant where nothing by that outline grows of itself: along streets above all (kerbside.py says which outline, by
# country), in parks and gardens too. An outline's species with their shares, and the latitudes and longitudes each is planted at.
WORLD, AMERICAS, EAST, INDIA = (-180, 180), (-170, -30), (95, 150), (60, 95)
PLANTED = dict(
    plane=[("Platanus x hispanica", 1, 0, 60, WORLD)],
    lime=[("Tilia x europaea", 1, 0, 70, WORLD)],
    locust=[("Gleditsia triacanthos", .9, 28, 60, WORLD), ("Robinia pseudoacacia", .4, 28, 60, WORLD), ("Fraxinus pennsylvanica", .3, 30, 60, AMERICAS), ("Fraxinus excelsior", .3, 36, 65, (-12, 60)), ("Azadirachta indica", 1, 0, 28, WORLD), ("Vachellia tortilis", .3, 0, 32, (-20, 60))],
    cherry=[("Prunus x yedoensis", 1, 24, 70, WORLD), ("Handroanthus heptaphyllus", 1, 0, 24, WORLD)],
    jacaranda=[("Jacaranda mimosifolia", 1, 14, 45, WORLD), ("Jacaranda mimosifolia", .2, 0, 14, WORLD), ("Samanea saman", .6, 0, 21, WORLD), ("Delonix regia", .5, 0, 27, WORLD)],
    fig=[("Ficus microcarpa", 1, 0, 38, WORLD), ("Camphora officinarum", 2.5, 22, 38, EAST), ("Magnolia grandiflora", 1.2, 27, 40, AMERICAS), ("Quercus ilex", 1, 36, 60, (-12, 45)), ("Ficus religiosa", 1.2, 0, 30, INDIA), ("Mangifera indica", .5, 0, 24, WORLD)],
    orange=[("Citrus x aurantium", 1, 0, 45, WORLD)],
    ginkgo=[("Ginkgo biloba", 1, 0, 60, WORLD)],
    elm=[("Zelkova serrata", 1, 24, 60, EAST), ("Zelkova serrata", .4, 24, 60, WORLD), ("Ulmus americana", .8, 28, 60, AMERICAS), ("Ulmus minor", .8, 28, 65, (-12, 60)), ("Ulmus parvifolia", .4, 0, 60, WORLD)],
    oak=[("Acer platanoides", 1, 38, 70, WORLD), ("Quercus robur", .5, 42, 70, (-12, 60)), ("Quercus rubra", .8, 34, 55, AMERICAS), ("Quercus virginiana", 2, 0, 34, AMERICAS)],
    cottonwood=[("Populus nigra", 1, 0, 70, WORLD)], aspen=[("Betula pendula", 1, 30, 75, WORLD)], cypress=[("Cupressus sempervirens", 1, 0, 60, WORLD)],
    spruce=[("Picea abies", 1, 38, 75, WORLD), ("Cedrus deodara", 1, 0, 44, WORLD)], pine=[("Pinus sylvestris", 1, 40, 75, WORLD), ("Pinus halepensis", 1, 0, 40, WORLD)], umbrella=[("Pinus pinea", 1, 0, 60, WORLD)],
    olive=[("Olea europaea", 1, 0, 60, WORLD)], eucalyptus=[("Eucalyptus globulus", 1, 0, 60, WORLD), ("Eucalyptus camaldulensis", 1, 0, 40, WORLD)], tropical=[("Terminalia catappa", 1, 0, 35, WORLD), ("Mangifera indica", .7, 0, 30, WORLD)],
    palm=[("Phoenix canariensis", .6, 25, 50, WORLD), ("Washingtonia robusta", .8, 22, 42, WORLD), ("Phoenix dactylifera", 1, 15, 36, (-20, 75)), ("Sabal palmetto", 1.5, 24, 34, (-98, -60)), ("Cocos nucifera", 1.2, 0, 22, WORLD), ("Roystonea regia", .8, 0, 27, WORLD)],
)


# What stands lower than that, by outline and place as above: bushes as tall as a man and more, and young trees. A species without an entry wears its kin's.
EUROPE, AFRICA, AUSTRALIA = (-25, 60), (-20, 55), (110, 180)
YOUNG = [("Tilia cordata sapling", 1, 0, 90, WORLD)]
THORNS = [("Dichrostachys cinerea", 1, 0, 36, AFRICA), ("Vachellia farnesiana", 1, 0, 60, AMERICAS), ("Vachellia nilotica", 1, 0, 60, (60, 95)), ("Vachellia farnesiana", 1, 0, 60, (95, 180)), ("Pistacia lentiscus", 1, 28, 60, (-20, 45))]
SMALL = {k: YOUNG for k in ("oak", "cottonwood", "aspen", "plane", "lime", "locust", "cherry", "ginkgo", "elm", "jacaranda", "fig", "orange", "tropical")} | dict(
    willow=[("Salix cinerea", 1, 0, 90, EUROPE), ("Salix bebbiana", 1, 0, 90, AMERICAS), ("Salix udensis", 1, 0, 90, (60, 180))], olive=THORNS, dry=THORNS, umbrella=THORNS,
    shrub=[("Corylus avellana", 1, 40, 66, EUROPE), ("Crataegus monogyna", .7, 40, 62, EUROPE), ("Salix caprea", .4, 44, 66, EUROPE), ("Salix phylicifolia", 1, 66, 90, EUROPE), ("Pistacia lentiscus", 1.5, 28, 44, (-20, 45)),
           ("Corylus americana", 1, 33, 60, AMERICAS), ("Cornus sericea", .6, 38, 66, AMERICAS), ("Salix alaxensis", 1, 60, 90, AMERICAS), ("Corylus heterophylla", 1, 28, 60, (60, 150)), ("Salix udensis", 1, 58, 90, (60, 180)),
           ("Dichrostachys cinerea", 1, 0, 30, AFRICA), ("Searsia lancea", .5, 16, 35, AFRICA), ("Ziziphus mauritiana", 1, 0, 30, INDIA), ("Leucaena leucocephala", 1, 0, 28, AMERICAS), ("Leucaena leucocephala", 1, 0, 25, (95, 180)),
           ("Leptospermum laevigatum", 1, 25, 60, AUSTRALIA)])
# And how small a tree of these outlines may still be: needles and fronds bear it.
LEAST_TALL = dict(spruce=1.5, pine=1.5, juniper=1.2, cypress=1.5, palm=1.8, eucalyptus=2.0)
BUSH = 4.5  # an entry lower than this is a bush or a young tree, and never stands in for a grown one


# Where the planes of squares and avenues are cut back to their knuckles every winter: a box of latitudes and longitudes, and the share kept so of those
# no taller than a cut tree stands. France, Switzerland, Spain and northern Italy; the Low Countries and the Rhine; England; San Francisco's Civic Center.
POLLARD, CUT = "Platanus x hispanica pollard", ((36, 48.9, -9.5, 14, .85), (48.9, 53.5, 1.7, 14, .5), (50, 56, -6, 1.7, .35), (37.70, 37.83, -122.53, -122.35, .85))


def pollarded(T: np.ndarray, town: np.ndarray, lat: float, lon: float) -> np.ndarray:
    """Which planes are pollards: low ones among houses. Neighbours are kept alike, for one gang goes down the whole row."""
    share = max((s for a, b, c, d, s in CUT if a <= lat < b and c <= lon < d), default=0)
    return (T[:, 2] > 3.5) & (T[:, 2] < 9.5) & (town > .3) & (_patch(T[:, 0] / 3, T[:, 1] / 3, POLLARD) < 3 * share - 1.5) & (share > 0)


# Wild conifers killed by beetles or fire stand on for decades, silver and broken: boxes as above, and their share. In the Rockies the forest survey of the
# Bighorns counts 6 dead ones an acre over 28 cm thick (fs.usda.gov, for_res_bighorn_nf); the share of all that is, and what it is farther north, are estimates.
DEAD, KILLED = "Pinus contorta snag", ((35, 60, -125, -103, .08), (55, 71, -168, -50, .03), (58, 71, 4, 180, .02))


def dead(T: np.ndarray, kind: np.ndarray, town: np.ndarray, lat: float, lon: float, rng) -> np.ndarray:
    """Which conifers are standing dead: more here, fewer there, for beetles and fire go from tree to tree."""
    share = max((s for a, b, c, d, s in KILLED if a <= lat < b and c <= lon < d), default=0)
    fir = np.isin(kind, [trees.NAMES.index("spruce"), trees.NAMES.index("pine")])
    return fir & (T[:, 2] > 6) & (T[:, 2] < 32) & (town < .3) & (rng.random(len(T)) < share * np.clip(1 + 1.2 * _patch(T[:, 0], T[:, 1], DEAD), .1, 4))


# Kinds that have a form of their own for the inside of a wood, where trees raced each other for the light: long bare trunks, and narrow, ragged crowns.
CROWDED = {k: k + " crowded" for k in ("Populus angustifolia", "Pinus contorta", "Fagus sylvatica", "Quercus robur", "Quercus rubra", "Acer saccharum",
                                              "Picea abies", "Pinus sylvestris")}


def crowded(T: np.ndarray) -> np.ndarray:
    """Which trees (rows of x, z, height, crown radius) grew up shut in: the crowns that reach three fifths of their height or more cover most of the
    ground round them, as far as half their height away."""
    out = np.zeros(len(T), bool)
    if len(T) < 4 or T.shape[1] < 4:
        return out
    k = min(16, len(T))
    d, j = cKDTree(T[:, :2]).query(T[:, :2], k=k, workers=-1)
    reach = np.maximum(.5 * T[:, 2], 3)[:, None]
    over = (T[j, 3] / reach) ** 2 * (d < reach) * (T[j, 2] > .6 * T[:, 2:3])
    return (T[:, 2] > 8) & (over.sum(1) > .7) & ((d < reach).sum(1) > 3)


def planted(look: str, lat: float, lon: float, table: dict = PLANTED) -> dict[str, float]:
    """The species people plant of an outline at a place, in shares; or with SMALL for a `table`, what stands low there."""
    rows = table.get(look, [])
    here = [(n, s) for n, s, lo, hi, (west, east) in rows if lo <= abs(lat) < hi and west <= lon <= east] or [r[:2] for r in rows]
    out: dict[str, float] = {}
    for n, s in here:
        out[n] = out.get(n, 0) + s / sum(s for _, s in here)
    return out


@functools.lru_cache(1)
def _index() -> dict:
    f = HOME / "index.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}


def assets() -> dict[str, dict]:
    return _index().get("assets", {})


@functools.lru_cache(None)
def stand_in(latin: str, lacking: frozenset = frozenset()) -> tuple[str, bool] | None:
    """The entry for a species by its Latin name, and whether it is the very species; None if nothing here is like it. `lacking`: entries that can't be had."""
    for k, a in assets().items():
        if a["latin"] == latin and k not in lacking:
            return k, True
    kin = [(len(p.replace("*", "")), k) for k, a in assets().items() if k not in lacking for p in a["for"] if fnmatchcase(latin, p)]
    return (max(kin)[1], False) if kin else None


LARGE = 40_000  # bytes of a picture that is worth a small copy


def halve(f: Path, to: Path) -> bool:
    """A picture once more at half its size, a quarter of the bytes, for phones and slow lines. viewer/src/lean.ts draws it as large as the whole one."""
    from PIL import Image
    im = Image.open(f)
    if im.width % 2 or im.height % 2 or im.mode not in ("RGB", "RGBA"):
        return False
    im.resize((im.width // 2, im.height // 2), Image.Resampling.BOX).save(to, "WEBP", quality=80, method=6, exact=True)
    return True


def files(ident: str) -> dict[str, Path]:
    """An entry's files. One that doesn't come with Photocopy (it has `sums`) is fetched the first time a place wants it, and kept; net.Unavailable if it can't be."""
    out, sums = {k: HOME / f"{ident}{end}" for k, end in PARTS.items()}, assets().get(ident, {}).get("sums")
    if not sums or all(f.is_file() for f in out.values()):
        return out
    whole = lambda k: lambda raw: hashlib.sha256(raw).hexdigest() == sums[k]
    urls = {k: (os.environ.get("PHOTOCOPY_LIBRARY") or _index().get("away", "")).rstrip("/") + f"/{f.name}?{sums[k][:12]}" for k, f in out.items()}
    for k, url in urls.items():
        if not url.startswith(("https://", "http://")):
            raise net.Unavailable(f"nobody says where {ident} is kept")
        if not whole(k)(net.get(url, keep=whole(k))):
            raise net.Unavailable(f"what came for {ident} isn't what was made")
    return {k: net.cache_path(url) for k, url in urls.items()}


def to_hand(latin: str) -> tuple[str, bool] | None:
    """The entry for a species, as `stand_in` says it, with its files here."""
    lacking: frozenset = frozenset()
    while (got := stand_in(latin, lacking)) and not _had(got[0]):
        lacking |= {got[0]}
    return got


def _had(ident: str) -> bool:
    try:
        return bool(files(ident))
    except net.Unavailable as e:
        print(f"  {assets()[ident]['name']} goes as its nearest kin: {e}")
        return False


def belongs(lat: float, lon: float, elev: float = 0.0) -> list[dict]:
    """The trees of a place by share, with the entry each is planted as: for `photocopy library LAT,LON` and for anyone else's program."""
    out: dict[str, dict] = {}
    for where, T in ((k, v) for k, v in flora.trees(flora.at(lat, lon), elev).items() if k in ("land", "river", "town")):
        for t, share in T:
            row = out.setdefault(t.latin, dict(name=re.sub("^planted ", "", t.name), latin=t.latin, look=t.look, land=0.0, river=0.0, town=0.0))
            row[where] = round(row[where] + share, 4)
    for row in out.values():
        got = stand_in(row["latin"])
        row["asset"], row["exact"] = got or (None, False)
    return sorted(out.values(), key=lambda r: -max(r["land"], r["river"], r["town"]))


def cast(T: np.ndarray, kind: np.ndarray, place: flora.Place, elev: np.ndarray, river: np.ndarray, town: np.ndarray, rng) -> tuple[np.ndarray, list[str], dict[str, float]]:
    """An entry for each tree (rows of x, z, height, and crown radius if known) whose outline is chosen: a number into the list that comes with it, -1 for
    none; and the share of trees by Latin name. Like stands with like, as in a wood."""
    out, tally = np.full(len(T), -1), {}
    if not len(T) or not assets():
        return out, [], tally
    every, names = np.full(len(T), -1), []
    number: dict[str, int] = {}
    band = np.rint(np.asarray(elev) / 100).astype(int)
    for b in np.unique(band):
        F = flora.trees(place, b * 100.0)
        for look in np.unique(kind[band == b]):
            here = {}
            for q, p in enumerate(("land", "river", "town")):
                for t, share in F[p]:
                    if trees.NAMES.index(t.look) == look:
                        here.setdefault(t.latin, [0, 0, 0])[q] += share
            if not here:
                here = {n: [share] * 3 for n, share in planted(trees.NAMES[look], place.lat, place.lon).items()}
            low = min([SAPLING, LEAST_TALL.get(trees.NAMES[look], SAPLING), *(.45 * assets()[g[0]]["h"] for t in here if (g := stand_in(t)))])  # (a juniper is grown at three metres)
            tall = T[:, 2] >= low
            for these, here in ((tall, here), (~tall & (T[:, 2] > .9), {n: [share] * 3 for n, share in planted(trees.NAMES[look], place.lat, place.lon, SMALL).items()})):
                i = np.nonzero((band == b) & (kind == look) & these)[0]
                if not len(i) or not here:
                    continue
                S = np.array(list(here.values()))
                r, c = river[i, None], town[i, None]
                w = S[:, 0] * (1 - r) * (1 - c) + S[:, 1] * r * (1 - .5 * c) + S[:, 2] * c * (1 - .5 * r) + 1e-6 * S.max(1)
                slim = np.log(np.maximum(T[i, 3], .1) / T[i, 2]) if T.shape[1] > 3 else None
                for q, t in enumerate(here):
                    w[:, q] *= np.exp(1.6 * _patch(T[i, 0], T[i, 1], t))
                    got = stand_in(t)
                    if got and slim is not None:  # the slender ones where slender crowns were measured, and no species more of all than its share
                        fit = np.exp(-.5 * ((slim - np.log(_slim(got[0]))) / .5) ** 2) + .05
                        w[:, q] *= fit / fit.mean()
                    if got:  # and the tallest are those that grow so tall: a sequoia stands over the firs
                        up = np.log(T[i, 2] / assets()[got[0]]["h"])
                        w[:, q] *= np.exp(-.5 * np.where(up > 0, up / .3, up / .9) ** 2) + 1e-4
                c = np.cumsum(w, 1)
                pick = np.argmax(c > rng.random((len(i), 1)) * c[:, -1:], 1)
                for q, t in enumerate(here):
                    every[i[pick == q]] = number.setdefault(t, len(number))
    if (q := number.get("Platanus x hispanica")) is not None and stand_in(POLLARD) and (low := (every == q) & pollarded(T, town, place.lat, place.lon)).any():
        every[low] = number.setdefault(POLLARD, len(number))
    dense = {k: v for k in list(number) if (got := stand_in(k)) and (v := CROWDED.get(assets()[got[0]]["latin"])) and stand_in(v)}  # kin that borrow the one form borrow the other
    if dense:
        shut = crowded(T) & (town < .5)  # (not among houses: there each had room, or was planted late, and a ball of leaves on a bare pole looks sawn)
        for k, v in dense.items():
            if (i := shut & (every == number[k])).any():
                every[i] = number.setdefault(v, len(number))
    if stand_in(DEAD) and (gone := dead(T, kind, town, place.lat, place.lon, rng) & (every >= 0)).any():
        every[gone] = number.setdefault(DEAD, len(number))
    names = list(number)
    # what is near counts for more: it is what will be looked at
    sight = 1 / (1 + (np.hypot(T[:, 0], T[:, 1]) / 150) ** 1.5)
    seen = np.bincount(every + 1, sight, len(names) + 1)[1:]
    tally = {names[q]: float(seen[q] / max(sight.sum(), 1e-9)) for q in np.argsort(-seen)}
    lacking: frozenset = frozenset()
    while True:
        much: dict[str, float] = {}
        for latin, s in tally.items():
            got = stand_in(latin, lacking)
            if got:
                much[got[0]] = much.get(got[0], 0) + s
        held = [k for k in sorted(much, key=lambda k: -much[k]) if much[k] >= LEAST]
        low = [k for k in held if assets()[k]["h"] < BUSH][:FEW]
        held = [k for k in held if assets()[k]["h"] >= BUSH][:MOST] + low
        if not (gone := {k for k in held if not _had(k)}):
            break
        lacking |= gone
    for q, latin in enumerate(names):
        got = stand_in(latin, lacking) or stand_in(latin)
        if got and got[0] in held:
            out[every == q] = held.index(got[0])
        elif got:  # too few to fetch a file for: they go as the most like them of what is held already
            me = assets()[got[0]]
            like = [k for k in held if (a := assets()[k])["look"] == me["look"] and (a["h"] < BUSH) == (me["h"] < BUSH)] or [k for k in held if me["h"] < BUSH and assets()[k]["h"] < BUSH]
            own = next((got[0] for k, v in CROWDED.items() if v == me["latin"] and (got := stand_in(k)) and got[0] in held), None)  # (first of all as the open form of its own kind)
            if own or like:
                out[every == q] = held.index(own or like[0])
    return out, held, tally


def giants(place: flora.Place, elev: float) -> np.ndarray:
    """How tall the tallest wild tree of each look gets at a place, as far as the entries here know."""
    out, F = np.zeros(len(trees.NAMES)), flora.trees(place, elev)
    for t, _ in (*F["land"], *F["river"]):
        if got := stand_in(t.latin):
            k = trees.NAMES.index(t.look)
            out[k] = max(out[k], assets()[got[0]]["h"])
    return out


def _slim(ident: str) -> float:
    """The crown's radius as a share of the height."""
    a = assets()[ident]
    return a["r"] / a["h"]


def grown(T: np.ndarray, cast: np.ndarray, held: list[str], near: np.ndarray, rng) -> tuple[np.ndarray, np.ndarray]:
    """The near trees (rows of x, z, height, crown radius) as wide as their species grow, for a slender one pulled wide is another
    tree. Where one leaves much of the measured crown open, a few of its kind share it. The rows, and which old row each comes from."""
    T, own = np.array(T, np.float32), np.array([_slim(k) for k in held] + [1.0])[cast]
    full = np.array([assets()[k]["r"] if assets()[k]["look"] == "palm" else 0 for k in held] + [0.0])[cast]  # a palm has its whole head before it has a stem
    usual = lambda k, h: np.where(full[k] > 0, full[k], h * own[k])
    i = np.nonzero(near & (cast >= 0))[0]
    if not len(i):
        return T, np.arange(len(T))
    wide = T[i, 3] / usual(i, T[i, 2])
    n = np.where(T[i, 2] > 5, np.clip(np.rint((wide / 1.15) ** 2), 1, 4), 1).astype(int)
    j = np.repeat(i, n - 1)
    a, q = rng.random(len(j)) * 2 * np.pi, T[j, 3] * np.sqrt(rng.uniform(.25, 1, len(j)))
    h = T[j, 2] * rng.uniform(.68, 1, len(j))
    more = np.column_stack([T[j, 0] + np.cos(a) * q, T[j, 1] + np.sin(a) * q, h, usual(j, h) * rng.uniform(.9, 1.2, len(j))])
    T[i, 3] = usual(i, T[i, 2]) * np.clip(wide, .74, 1.25)
    return np.vstack([T, more]).astype(np.float32), np.concatenate([np.arange(len(T)), j])


def _patch(x: np.ndarray, z: np.ndarray, name: str) -> np.ndarray:
    """A smooth field, a different one for each name: about -1 to 1, changing over some tens of metres."""
    r = np.random.default_rng(sum(ord(c) * 31**(i % 5) for i, c in enumerate(name)))
    out = np.zeros(len(x))
    for size, amp in ((32, .6), (110, .5), (450, .4)):
        for _ in range(4):
            a, p, q = r.uniform(0, 6.283), r.uniform(0, 6.283), r.uniform(.6, 1.6)
            out += amp * np.sin((x * np.cos(a) + z * np.sin(a)) / size * q * 2.5 + p) / 1.5
    return out


LEAFY = ("shrub", "broadshrub", "sclero", "broad", "sage", "rabbitbrush", "dwarf", "saltbush", "cushion", "creosote", "protea", "gorse", "broom", "krummholz", "lavender", "fern", "bracken")  # the outlines of low plants (flora_plants.py) that twigs can be put on; the rest are drawn as what they are

STRICT = LEAFY[LEAFY.index("protea"):]  # and those of them that only their own twigs suit: a hakea is no protea because its leaves are like one's


# Pictures so full of leaves that no light comes through between them. A bush in these is a heap of smeared cards near by, and the viewer's own sparser twigs
# suit it better, so nobody wears them: at a threshold of alpha 110, their first cell fills 90 of every 100 pixels between the ends of its rows.
CLOTTED = ("arctostaphylos-patula", "atriplex-confertifolia", "betula-nana", "calotropis-procera", "carissa-spinarum", "cistus-salviifolius", "clerodendrum-paniculatum", "cornus-sanguinea", "lantana-camara",
           "salix-arctica", "scaevola-taccada", "symphoricarpos-occidentalis", "vaccinium-myrtillus", "viburnum-opulus", "ziziphus-nummularia")
# whose open twigs stand for theirs, where the leaves are as large and as whole-edged (without them a karonda at the Taj Mahal was a clipped cypress)
INSTEAD = {"Carissa *": "ilex-glabra", "Ziziphus *": "grewia-bicolor"}


@functools.lru_cache(1)
def brush() -> dict[str, dict]:
    """The shrubs: made by library/make/brush.py."""
    f = HOME / "brush" / "brush.json"
    return json.loads(f.read_text(encoding="utf-8"))["assets"] if f.is_file() else {}


@functools.lru_cache(None)
def twigs(latin: str, form: str) -> str | None:
    """Whose twigs a low plant wears: its own, its nearest kin's, or None if its outline isn't a leafy bush's or nothing here is like it."""
    if form not in LEAFY:
        return None
    kin = [(99 if a["latin"] == latin else len(p.replace("*", "")), k) for k, a in brush().items() if a["body"] == form or not {a["body"], form} & set(STRICT) for p in (a["latin"], *a["for"]) if fnmatchcase(latin, p)]
    if kin and (own := max(kin)[1]) not in CLOTTED:
        return own
    return next((k for p, k in INSTEAD.items() if kin and form not in STRICT and fnmatchcase(latin, p)), None)


def lend_twigs(held: list[str], out: Path) -> tuple[dict[str, dict], int]:
    """The same for shrubs as `lend` does for trees: what the viewer is to know of each entry by its name, and how many bytes were copied."""
    rows, size = {}, 0
    for ident in dict.fromkeys(held):
        a, raw = brush()[ident], (HOME / "brush" / f"{ident}.webp").read_bytes()
        (Path(out) / f"brush_{ident}.webp").write_bytes(raw)
        size += len(raw)
        rows[ident] = dict(file=f"brush_{ident}.webp", look=a["look"], **(dict(bloom=a["bloom"]) if "bloom" in a else {}))
    return rows, size


@functools.lru_cache(1)
def hedges() -> dict[str, dict]:
    """The faces of clipped hedges: made by library/make/hedges.py."""
    f = HOME / "hedge" / "hedge.json"
    return json.loads(f.read_text(encoding="utf-8"))["assets"] if f.is_file() else {}


@functools.lru_cache(None)
def face(latin: str) -> str | None:
    """Whose face a hedge wears: its own, its nearest kin's, or None."""
    latin = latin.replace("×", "x")
    kin = [(99 if a["latin"] == latin else len(p.replace("*", "")), k) for k, a in hedges().items() for p in (a["latin"], *a["for"]) if fnmatchcase(latin, p)]
    return max(kin)[1] if kin else None


def lend_faces(held: list[str], out: Path) -> tuple[dict[str, dict], int]:
    """The same for hedges: each one's picture, and how many metres that is across."""
    rows, size = {}, 0
    for ident in dict.fromkeys(held):
        raw = (HOME / "hedge" / f"{ident}.webp").read_bytes()
        (Path(out) / f"hedge_{ident}.webp").write_bytes(raw)
        size += len(raw)
        rows[ident] = dict(file=f"hedge_{ident}.webp", across=hedges()[ident]["across"])
    return rows, size


def lend(held: list[str], out: Path) -> tuple[list[dict], int]:
    """Copy entries into a world's own folder, so that it stands by itself, and with them each bark they wear, once. What the viewer is to know of each, and how many bytes they are."""
    rows, size, worn = [], 0, {}
    for ident in held:
        named = {}
        for part, f in files(ident).items():
            to = f"tree_{ident}" + (".gzb" if part == "shape" else PARTS[part])
            raw = f.read_bytes()
            (Path(out) / to).write_bytes(raw)
            named[part] = to
            size += len(raw)
        a = assets()[ident]
        scan = a.get("scan")
        if scan and scan not in worn:
            raw, b = (HOME / "bark" / f"{scan}.webp").read_bytes(), barks()[scan]
            (Path(out) / f"bark_{scan}.webp").write_bytes(raw)
            size += len(raw)
            worn[scan] = dict(file=f"bark_{scan}.webp", metres=[round(m, 3) for m in b["metres"]], depth=b["depth"])
        tile = worn[scan] | dict(metres=[round(m * a.get(q, 1), 3) for m, q in zip(worn[scan]["metres"], ("broad", "stretch"))]) if scan else None
        rows.append(dict(id=ident, **{k: a[k] for k in a if k not in ("for", "sums", "size", "cover", "kind", "scan", "stretch", "broad")}, **(dict(tile=tile) if scan else {}), files=named))
    return rows, size


def surfaces(kind: str) -> dict:
    """A pack of surfaces (docs/photocopy/MATERIALS.md): its `kinds`, and `steep`, the slope that the full swing of a tilt stands for."""
    return json.loads((HOME / kind / f"{kind}.json").read_text())


def lend_surfaces(kind: str, held: list[str], out: Path, finest: bool = False, only: int | None = None) -> tuple[dict, int]:
    """Copy surfaces of a pack into a world's own folder: the world's `materials`, and how many bytes they are. `finest`: only each one's smallest size;
    `only`: that one, counted from the coarsest."""
    pack, rows, size = surfaces(kind), [], 0
    for q in pack["kinds"]:
        if q["id"] not in held:
            continue
        sizes = []
        for z in q["sizes"][-1:] if finest else q["sizes"] if only is None else [q["sizes"][only]]:
            named = {}
            for which in ("files", "other"):
                for part, f in z.get(which, {}).items():
                    raw = (HOME / kind / f).read_bytes()
                    (Path(out) / f"{kind}_{f}").write_bytes(raw)
                    named.setdefault(which, {})[part] = f"{kind}_{f}"
                    size += len(raw)
            sizes.append({k: z[k] for k in ("metres", "depth", "level", "beds") if k in z} | named)
        rows.append({k: q[k] for k in ("id", "name", "colour", "rough", "stain", "turns", "follows") if k in q} | dict(sizes=sizes))
    return dict(steep=pack["steep"], list=rows), size


# ---------------------------------------------------------------------------------------------------- for use elsewhere

def read(ident: str, which: int = 0) -> dict:
    """One specimen in metres. `which`: 0 grew in the open, 1 between, 2 in a closed wood.

    `cards`   its twigs: middle, half breadth, half length, half depth (the side it turns to the light), which way out of the crown is, tone,
              how open to the sky, which twig it is
    `tubes`   its trunk and limbs, stoutest first, each as (points, radii, which way they run, how open to the sky, where round it the bark
              begins, how far along that is, how stout the whole limb is that it is a length of)
    `twigs`   what a twig is like close by, in shares of its length with its foot at (0, 0, 0), along y, its light side to z:
              leaves (foot, ahead, across, light, which leaf picture), wood (four points and radii a shoot) and its thirteen sides"""
    import gzip
    import json
    import struct
    a, raw = assets()[ident], gzip.decompress(files(ident)["shape"].read_bytes())
    size = struct.unpack_from("<I", raw)[0]
    head = json.loads(raw[4:4 + size])
    at, R, H, RINGS, LRINGS = 4 + size, a["r"], a["h"], head["rings"], head["lrings"]
    for i in range(head["specimens"]):
        n, m = struct.unpack_from("<2H", raw, at)
        if i == which:
            here, count, limbs = at + 8, n, m
        at += 8 + n * 26 + (RINGS + m * LRINGS) * 18
    scale, share = np.cbrt(H * R * R), np.array([R, H, R])

    def take(count: int, wide: int, kind: str) -> np.ndarray:
        nonlocal at
        v = np.frombuffer(raw, kind, count * wide, at).reshape(wide, count).T
        at += v.nbytes
        return v.astype(float)
    twigs = []
    for k, n in enumerate(head["units"]):
        q, light, bloom = take(n, 9, "<i2") / 20000, take(n, 1, "u1")[:, 0] / 127.5, take(n, 1, "u1")[:, 0] > 0
        flowers = bloom.any()
        pic = np.where(bloom, 2, np.arange(n) % (2 if flowers else 3))
        twigs.append(dict(foot=q[:, :3], ahead=q[:, 3:6], across=q[:, 6:] * np.array(head["twigs"][k]["wide"])[pic][:, None], light=light, bloom=bloom, picture=pic, wood=np.array(head["wood"][k]).reshape(-1, 4, 4), **head["twigs"][k]))
    at, n = here, count
    c, u, v = (take(n, 3, "<i2") for _ in range(3))
    c, u, v = c / 8000 * share, u / 30000 * scale, v / 30000 * scale
    lines = [(take(k, 3, "<i2") / 8000 * share, *(take(k, 2, "<i2") / [100000, 4000] * scale).T) for k in (RINGS, limbs * LRINGS)]
    look, face = take(n, 4, "u1"), take(n, 4, "u1")
    ways = []
    for k in (RINGS, limbs * LRINGS):
        d, side = take(k, 4, "u1"), take(k, 4, "u1")
        ways.append((d[:, :3] / 127.5 - 1, d[:, 3] / 255, side[:, :3] / 127.5 - 1))
    tubes = [[v[i:i + step] for v in (p, r, d, o, side, run)] for (p, r, run), (d, o, side), step in ((lines[0], ways[0], RINGS), (lines[1], ways[1], LRINGS)) for i in range(0, len(p), step)]
    ends = {tuple(t[0][-1]): j for j, t in enumerate(tubes)}
    for j, t in enumerate(tubes):
        first = j
        while (before := ends.get(tuple(tubes[first][0][0]), j)) != j:
            first = before
        t.append(float(tubes[first][1].max()))
    code = look[:, 3].astype(int)
    w = np.cross(u, v)
    w *= np.where(code & 8, -1, 1)[:, None] * (np.linalg.norm(v, axis=1) / np.maximum(np.linalg.norm(w, axis=1), 1e-9))[:, None]
    return dict(cards=dict(middle=c, breadth=u, length=v, depth=w, facing=face[:, :3] / 127.5 - 1, open=look[:, 0] / 255, tone=look[:, 1] / 255, picture=code & 7, slice=code >> 4), tubes=tubes, twigs=twigs)


def _srgb(lin: np.ndarray) -> np.ndarray:
    lin = np.clip(lin, 0, 1)
    return np.where(lin <= .0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - .055)


def pictures(ident: str):
    """Its sheet (or two side by side, for a kind that flowers) in its real colours, as an image with a clear ground: four by four pictures each,
    the twig from its thirteen sides and then three leaves. A palm's twigs are lengths of a frond."""
    from PIL import Image, ImageFilter
    a, f = assets()[ident], files(ident)
    im = np.asarray(Image.open(f["image"]).convert("RGB"), float) / 255
    n = im.shape[0] // 2
    what = np.asarray(Image.open(f["facts"]).convert("RGB").getchannel("B").filter(ImageFilter.MedianFilter(3)).resize((im.shape[1], n), Image.Resampling.NEAREST), float)[..., None] / 255  # packed hard, and so speckled
    if a.get("flower") and im.shape[1] > im.shape[0]:
        what[:, im.shape[1] // 2:] = np.minimum(what[:, im.shape[1] // 2:], .8)  # the second sheet is of twigs that don't flower
    # petals let light through, which a plain material can't say: they are a little paler for it
    usual = np.where(what > .85, np.multiply(a.get("flower", a["twig"]), 1.45 if a.get("flower") and not a.get("fruit") else 1), np.where(what > .47, a["leaf"], a["twig"]))
    if a.get("backs"):  # its corners' colours stop at 1, so the picture is as bright as the paler side, and `_leaves` takes that off the face
        usual = usual * np.where((what > .47) & (what <= .85), np.maximum(a["under"], 1), 1)
    return Image.fromarray((np.dstack([_srgb(np.minimum(im[:n] ** 2.2 * 2 * usual, 1)), im[n:, :, :1]]) * 255 + .5).astype(np.uint8), "RGBA")


def relief(ident: str):
    """Which way each point of `pictures` faces, as a normal map: the ribs and the quilting of a leaf, and the leaves of a twig."""
    from PIL import Image
    xy = np.asarray(Image.open(files(ident)["facts"]).convert("RGB"), float)[..., :2] / 127.5 - 1.004
    z = np.sqrt(np.clip(1 - (xy**2).sum(-1), .04, 1))
    return Image.fromarray(np.dstack([xy * 127.5 + 128, z * 127.5 + 128]).clip(0, 255).astype(np.uint8))


YOUNG = .035  # metres: the radius below which a limb's bark is still smooth


@functools.lru_cache(1)
def barks() -> dict[str, dict]:
    import json
    return json.loads((HOME / "bark" / "bark.json").read_text())["assets"]


def bark(ident: str, px: int = 1024):
    """The bark this tree wears: its colour, which way each point leans (for a normal map), and how many metres a tile covers across and up."""
    from PIL import Image
    a = assets()[ident]
    b = barks()[a["scan"]]
    im = Image.open(HOME / "bark" / f"{a['scan']}.webp").convert("RGB")
    w, h = im.size
    metres = [b["metres"][0] * a.get("broad", 1), b["metres"][1] * a.get("stretch", 1)]
    share = np.asarray(im.crop((0, 0, w, h // 2)).resize((px, px * h // 2 // w), Image.Resampling.LANCZOS), float) / 255
    up = np.asarray(im.crop((0, h // 2, w, h)).convert("F").resize((px, px * h // 2 // w), Image.Resampling.LANCZOS), float) / 255
    # its own colours, darkest in the furrows
    light, dark = np.array(a["bark"][0]), np.array(a["bark"][1])
    most = _palest(a)  # `_wood` takes it down to each part's own
    dark, light = dark * most / light, most
    k = np.clip(up * 1.25 - .05, 0, 1)[..., None] ** .8
    lin = share**2.2 * 2 * (dark + (light - dark) * (.35 + .65 * k))
    m = b["metres"][0] / px
    gx, gy = ((np.roll(up, -1, i) - np.roll(up, 1, i)) / 2 * b["depth"] / m for i in (1, 0))
    n = np.dstack([-gx, gy, np.ones_like(up)])
    n /= np.linalg.norm(n, axis=2)[..., None]
    return Image.fromarray((_srgb(lin) * 255 + .5).astype(np.uint8)), Image.fromarray(((n * .5 + .5) * 255 + .5).astype(np.uint8)), metres


def _palest(a: dict) -> np.ndarray:
    """The palest its wood is anywhere: at the foot, higher up, or where it is still a twig."""
    return np.max([a["bark"][0], a["upper"][:3] if "upper" in a else a["bark"][0], a["twig"]], 0)


def _stain(small: np.ndarray, uv: np.ndarray) -> np.ndarray:
    """The bark's colour there with all its grain smoothed out."""
    h, w = small.shape[:2]
    return np.column_stack([ndimage.map_coordinates(small[..., k], [uv[:, 1] % 1 * h - .5, uv[:, 0] % 1 * w - .5], order=1, mode="grid-wrap") for k in range(3)])


def _off(bole: tuple, p: np.ndarray) -> tuple[np.ndarray, ...]:
    """How far places are off the trunk's bark on the level (less than nothing: inside it), which way is out of it there, how stout it is, where on its bark
    that is (up it, and round it), which way the bark faces (up, where a trunk narrows fast), and how far
    a step out on the level takes one from it."""
    line, S, W, r, run = bole
    k = np.interp(p[:, 1], line[:, 1], np.arange(len(line)))
    i = np.minimum(k.astype(int), len(line) - 2)
    f = (k - i)[:, None]
    out = p - line[i] * (1 - f) - line[i + 1] * f
    q = np.arctan2((out * (W[i] * (1 - f) + W[i + 1] * f)).sum(1), (out * (S[i] * (1 - f) + S[i + 1] * f)).sum(1)) / (2 * np.pi) % 1 * (r.shape[1] - 1)
    a = np.minimum(q.astype(int), r.shape[1] - 2)
    g = q - a
    stout = (r[i, a] * (1 - g) + r[i, a + 1] * g) * (1 - f[:, 0]) + (r[i + 1, a] * (1 - g) + r[i + 1, a + 1] * g) * f[:, 0]
    out[:, 1] = 0
    far = np.linalg.norm(out, axis=1)
    out /= np.maximum(far, 1e-9)[:, None]
    ring = lambda n: r[n, a] * (1 - g) + r[n, a + 1] * g
    lean = lambda n: (ring(np.minimum(n + 1, len(line) - 1)) - ring(np.maximum(n - 1, 0))) / np.maximum(line[np.minimum(n + 1, len(line) - 1), 1] - line[np.maximum(n - 1, 0), 1], 1e-6)
    axis = lambda n: (line[np.minimum(n + 1, len(line) - 1)] - line[np.maximum(n - 1, 0)]) / np.maximum(line[np.minimum(n + 1, len(line) - 1), 1] - line[np.maximum(n - 1, 0), 1], 1e-6)[:, None]
    slope = lean(i) * (1 - f[:, 0]) + lean(i + 1) * f[:, 0] + ((axis(i) * (1 - f) + axis(i + 1) * f) * out).sum(1)
    slope = np.clip(slope, -3, 3)[:, None]
    square = 1 / np.sqrt(1 + slope**2)
    return far - stout, out, stout, np.column_stack([np.interp(k, np.arange(len(run)), run), q / (r.shape[1] - 1) * 2 * np.pi]), (out - slope * [0, 1, 0]) * square, square


def _fillet(bole: tuple, pos: np.ndarray, nor: np.ndarray, ring: np.ndarray, rad: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Where a limb comes out of the trunk its skin spreads until it lies on the trunk's: each point the more, the nearer it is to that bark. So the two meet
    as one, with one light on both, and no edge between them. The same rule as `joined` in viewer/src/trees.ts. Also how near each point is (1: on the bark)."""
    d, out, stout, _, _, square = (v.reshape(*pos.shape[:2], -1) for v in _off(bole, pos.reshape(-1, 3)))
    d = d * square  # square to the bark, not on the level
    k = np.minimum(.85 * rad[:, None, None], .5 * stout)
    w = np.clip(1 - d / np.maximum(k, 1e-6), 0, 1)
    p = pos + ring * k * (1 - np.sqrt(1 - w**2))
    d2, out, _, _, face, square = (v.reshape(*pos.shape[:2], -1) for v in _off(bole, p.reshape(-1, 3)))
    p = p + out * np.where(w > 0, (np.maximum(d, -k) - .012 * stout * w) / square - d2, 0)
    n = nor * np.maximum(np.sqrt(1 - w**2), 1e-3) + face * w
    return p, n / np.maximum(np.linalg.norm(n, axis=-1), 1e-9)[..., None], w[..., 0] ** 2


def _wood(tubes: list, metres: list[float], flute: float, foot: float, tone: dict, trunk: bool = True) -> dict:
    """Trunk (the first of them, if there is a `trunk`) and limbs as one mesh with bark laid round them. flute: how deep the trunk's folds are, as a share of its radius.
    tone: its colour at the `foot`, its colour `above` some height `y`, and that of its `twig`s, which branches `slim` metres thick (their radius) begin to have."""
    P, N, T, F, R, at, bole, tint, moved = [], [], [], [], [], 0, None, [], {}
    for j, (line, rad, way, _, side, run, stout) in enumerate(tubes):
        joins = bole is not None and float(rad[0]) > .03 and bool((_off(bole, line)[0] < 1.6 * rad).any())
        if joins:  # closer rings where it comes out of the trunk
            s = np.linspace(0, len(line) - 1, 4 * (len(line) - 1) + 1)
            line, way, side, rad, run = _curve(line, s), _curve(way, s), _curve(side, s), np.interp(s, np.arange(len(rad)), rad), np.interp(s, np.arange(len(run)), run)
        if j == 0 and trunk:  # the trunk, in closer rings
            s = np.linspace(0, len(line) - 1, 72)
            line, way, side = _curve(line, s), _curve(way, s), _curve(side, s)
            run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
            rad = _curve(rad[:, None], s)[:, 0]
        way = way / np.maximum(np.linalg.norm(way, axis=1), 1e-9)[:, None]
        big = float(rad.max())
        sides = 64 if j == 0 and trunk else int(np.clip(stout * 70, 5, 28))  # as many all along a limb, or its lengths would not meet
        S = side - way * (side * way).sum(1, keepdims=True)
        S /= np.maximum(np.linalg.norm(S, axis=1), 1e-9)[:, None]
        W = np.cross(way, S)
        q = np.arange(sides + 1) / sides * 2 * np.pi
        r = np.repeat(rad[:, None], sides + 1, 1)
        if j == 0 and trunk:
            y = np.maximum(line[:, 1:2], 0)
            root = np.exp(-y / (foot * 1.8))
            folds = sum(a * np.cos(k * q + p + y * w / max(foot, .1)) for a, k, p, w in ((.5, 3, 1.1, .10), (.7, 5, .4, -.07), (.6, 7, 2.0, .05), (.16, 11, 5.0, .06)))
            r = r * (1 + folds * (flute % 1 * (.6 + .4 * root) + .22 * root * min(1, flute % 1 / .03)))
            if flute >= 1:  # great roots that stand out as plates, as a kapok's
                r += np.maximum(np.cos(5 * q + .4 + .5 * np.sin(2 * q)), 0) ** 6 * np.floor(flute) / 10 * foot * np.exp(-y / (foot * 2.4))
        ring = S[:, None] * np.cos(q)[None, :, None] + W[:, None] * np.sin(q)[None, :, None]
        pos = line[:, None] + ring * r[..., None]
        if j == 0 and trunk:  # where it is stouter its bark is drawn as much longer as it is drawn wider, or its foot would look combed sideways
            wide = r.mean(1)
            middle = float(np.interp(1.3, line[:, 1], wide))  # as stout as it is at the height of one's chest
            run = np.concatenate([[0], np.cumsum(np.diff(run) * np.clip(2 * middle / np.maximum(wide[1:] + wide[:-1], 1e-4), .25, 2.5))])
        fine = np.clip((big / .22) ** .5, .28, 1.0)  # young bark is finer
        turns = max(1, round(2 * np.pi * (middle if j == 0 and trunk else float(np.median(rad))) / metres[0] / fine)) if big > .06 else 2 * np.pi * big / metres[0] / fine
        U = np.stack(np.broadcast_arrays(q[None] / (2 * np.pi) * turns, -run[:, None] / metres[1] / fine), -1)
        du, dv = np.gradient(pos, axis=1), np.gradient(pos, axis=0)
        du[:, 0] = du[:, -1] = pos[:, 1] - pos[:, -2]
        nor = np.cross(du, dv)
        nor *= np.sign((nor * ring).sum(-1, keepdims=True))
        nor /= np.maximum(np.linalg.norm(nor, axis=-1), 1e-12)[..., None]
        own = np.repeat(rad, sides + 1)
        tint.append(np.ones((len(own), 3)))
        if j == 0 and trunk:
            bole, turns_, fine_ = (line, S, W, r, run), turns, fine
        elif joins:
            pos, nor, near = _fillet(bole, pos, nor, ring, rad)
            off, _, stout_, on, *_ = _off(bole, pos.reshape(-1, 3))
            own = own + (np.maximum(own, stout_) - own) * near.ravel()
            if "stains" in tone and near.max() > .5 and stout not in moved:
                # its bark is laid so that where it lies on the trunk's it is about as light, and what is left of the difference is tinted away: no stain ends at the join
                w, u = near.ravel()[:, None], U.reshape(-1, 2)
                seen = (off > -.05 * stout_) & (near.ravel() > .3)
                want = _stain(tone["stains"], np.column_stack([on[:, 1] / (2 * np.pi) * turns_, -on[:, 0] / metres[1] / fine_]))
                lay = lambda q: np.log(want[seen] / _stain(tone["stains"], u[seen] + q))
                moved[stout] = min(((a / 8, b / 8) for a in range(8) for b in range(8)), key=lambda q: (np.maximum(lay(q), 0) ** 2 + .2 * lay(q) ** 2).mean()) if seen.any() else (0, 0)
                tint[-1] = (want / _stain(tone["stains"], u + moved[stout])) ** w
        U = U + np.array(moved.get(stout, (0, 0)))
        i, o = (x.ravel() for x in np.meshgrid(np.arange(sides), np.arange(len(line) - 1)))
        a = at + o * (sides + 1) + i
        F.append(np.column_stack([a, a + 1, a + sides + 1, a + 1, a + sides + 2, a + sides + 1]).reshape(-1, 3))
        P.append(pos.reshape(-1, 3)); N.append(nor.reshape(-1, 3)); T.append(U.reshape(-1, 2)); R.append(own)
        at += len(P[-1])
    F = np.vstack(F)
    P, N = np.vstack(P), np.vstack(N)
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    back = (np.cross(b - a, c - a) * N[F[:, 0]]).sum(1) < 0
    F[back] = F[back][:, ::-1]
    out = dict(tri=F, POSITION=P.astype(np.float32), NORMAL=N.astype(np.float32), TEXCOORD_0=np.vstack(T).astype(np.float32))
    a = np.arctan2(P[:, 2], P[:, 0])  # it gives way in tongues, not along a line
    if tone["y"] < 0:  # but the green sleeve under a royal palm's crown has an edge as level as a cut
        t = np.clip((P[:, 1] + tone["y"]) / .02 + .5, 0, 1)[:, None]
    else:
        t = np.clip((P[:, 1] / tone["y"] - 1 + .16 * np.sin(a * 3 + 1) + .10 * np.sin(a * 7 + P[:, 1] * 2)) / .3 + .5, 0, 1)[:, None]
    slim = np.clip((tone["slim"] - np.concatenate(R)) / (tone["slim"] * .7), 0, 1)[:, None]
    limb = 1 - .36 * np.clip((.17 - np.concatenate(R)) / .11, 0, 1)[:, None] * (0 if tone["pale"] else 1)  # limbs are darker than the trunk, but where a kind's upper bark is known
    c = (tone["foot"] + (tone["above"] - tone["foot"]) * t) * limb
    out["COLOR_0"] = (np.column_stack([np.clip((c + (tone["twig"] - c) * slim) * np.vstack(tint), 0, 1), np.ones(len(P))]) * 255 + .5).astype(np.uint8)
    return out


def _curve(p: np.ndarray, s: np.ndarray) -> np.ndarray:
    """Through the points smoothly, at places counted in points."""
    i = np.minimum(s.astype(int), len(p) - 2)
    f = (s - i)[:, None]
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    a, b, c, d = q[i], q[i + 1], q[i + 2], q[i + 3]
    return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f**2 + (3 * b - a - 3 * c + d) * f**3)


def _leaves(s: dict, rng, most: int, back=None, fruit: bool | str = False) -> tuple[dict, dict]:
    """Every leaf of every twig, folded along its midrib and hung a little its own way; and the twigs' own wood."""
    k = s["cards"]
    P, N, T, C, W, w0 = [], [], [], [], [], 0
    WP, WT, B = [], [], []
    out = k["facing"] / np.maximum(np.linalg.norm(k["facing"], axis=1), 1e-6)[:, None]
    total = sum((k["picture"] % len(s["twigs"]) == j).sum() * len(t["foot"]) for j, t in enumerate(s["twigs"]))
    keep = min(1, most / max(total, 1))
    for j, t in enumerate(s["twigs"]):
        m = np.nonzero(k["picture"] % len(s["twigs"]) == j)[0]
        if not len(m):
            continue
        M = np.stack([k["breadth"][m] * 2, k["length"][m] * 2, k["depth"][m] * 2], 2)  # twig to tree
        foot = k["middle"][m] - k["length"][m]
        n, still = len(t["foot"]), bool(t.get("still"))  # a palm's leaflet is three lengths of itself, and each stays where it is
        i, l = (x.ravel() for x in np.meshgrid(np.arange(len(m)), np.arange(n), indexing="ij"))
        if keep < 1:
            hold = rng.random(len(i)) < keep if not still else np.repeat(rng.random(len(i) // 3) < keep, 3)
            i, l = i[hold], l[hold]
        grow = keep ** -.42 * np.clip(rng.lognormal(0, .14, len(i)), .6, 1.4)[:, None] if not still else np.ones((len(i), 1))
        broad = keep ** -.8 if still else 1
        at = foot[i] + np.einsum("nij,nj->ni", M[i], t["foot"][l])
        x = np.einsum("nij,nj->ni", M[i], t["ahead"][l]) * grow
        y = np.einsum("nij,nj->ni", M[i], t["across"][l]) * grow * broad
        L = np.linalg.norm(x, axis=1)[:, None]
        # its own way of hanging: tipped, rolled and curled unlike its fellows on the next twig
        if not still:
            x = x + (rng.normal(0, .16, x.shape) - [0, .10, 0]) * L
        x *= L / np.linalg.norm(x, axis=1)[:, None]
        z = np.cross(x, y) * np.sign(np.linalg.det(M) + 1e-12)[i][:, None]  # half the twigs are mirrored, and their leaves would lie on their faces
        z /= np.maximum(np.linalg.norm(z, axis=1), 1e-9)[:, None]
        # a leaf turns on its stalk until its face is to the light: up, and out of the crown
        bloom = t["bloom"][l]
        away = at * [1, 0, 1] / np.maximum(np.linalg.norm(at[:, [0, 2]], axis=1), .05)[:, None] * .75 + out[m][i] * .4 + [0, .5, 0]
        z = np.where(((z * away).sum(1) < -.03) & (rng.random(len(i)) < .93) & ~bloom, -1.0, 1.0)[:, None] * z
        wide = np.linalg.norm(y, axis=1)[:, None]
        y = np.cross(z, x) / L * wide + z * wide * rng.normal(0, .22, (len(i), 1)) * (not still)
        fold = np.abs(rng.normal(.22, .10, (len(i), 1)) * (not still) + .25 * still) * wide * .5 * ~bloom[:, None]
        curl = rng.normal(.10, .07, (len(i), 1)) * L * ~bloom[:, None] * (not still)
        v = np.stack([at - y / 2 + z * fold, at, at + y / 2 + z * fold, at + x - y / 2 + z * (fold - curl), at + x - z * curl * .8, at + x + y / 2 + z * (fold - curl)], 1)
        tilt = (fold / wide * 2)
        nl, nr = z + y / wide * tilt, z - y / wide * tilt
        nn = np.stack([nl, z, nr, nl + x / L * .2, z + x / L * .2, nr + x / L * .2], 1)
        nn = nn + (out[m][i] * .35)[:, None]
        nn /= np.linalg.norm(nn, axis=2)[..., None]
        pic = t["picture"][l]
        col, row = (13 + pic) % 4, 3
        flip = np.where(rng.random(len(i)) < .5, 1.0, -1.0)
        U = np.stack([np.stack([(col + .5 + e * .492 * flip) / 4, np.full(len(i), (row + (1 - (.006 + .988 * h)))) / 4], 1) for h in (0, 1) for e in (-1, 0, 1)], 1)
        U[..., 0] = (U[..., 0] + j) / len(s["twigs"])
        # age and place: old leaves inside are darker and bluer, young ones out at the ends lighter and yellower
        tone = np.clip(.62 + .30 * k["tone"][m][i] + .22 * (t["light"][l] - 1) + rng.normal(0, .07, len(i)) * (not still), .3, 1) * np.sqrt(np.clip(.45 + k["open"][m][i], 0, 1))
        warm = rng.normal(0, .06, len(i)) * (not still) + .10 * (k["tone"][m][i] - .5)
        sick = np.where(rng.random(len(i)) < .012, .35, 0) * (not still)
        tint = np.clip(np.stack([tone * (1 + warm + sick), tone, tone * (1 - warm * 1.5 - sick)], 1), 0, 1)
        tint[bloom] = np.clip(.8 + .2 * k["tone"][m][i], 0, 1)[bloom][:, None]
        if still:  # its three lengths are one leaflet, which bows: they share their lean where they meet, and each has a joint of its own halfway
            by = lambda q: q.reshape(-1, 3, *q.shape[1:])
            lean, run, Z = by(nn), by(x / L), np.repeat(by(z)[:, :, None], 2, 2)
            Z[:, 1:, 0] = Z[:, :-1, 1] = Z[:, 1:, 0] + Z[:, :-1, 1]  # and fold alike there, or a crack opens
            Z = Z.reshape(-1, 2, 1, 3) / np.linalg.norm(Z.reshape(-1, 2, 1, 3), axis=3, keepdims=True)
            v += ((Z - z[:, None, None]) * (np.array([1, 0, 1])[:, None] * fold[:, None, None])).reshape(-1, 6, 3)
            lean[:, 1:, :3] = lean[:, :-1, 3:] = lean[:, 1:, :3] + lean[:, :-1, 3:]
            nn = lean.reshape(nn.shape) / np.maximum(np.linalg.norm(lean, axis=3), 1e-9).reshape(len(nn), 6, 1)
            ends = np.concatenate([run[:, :1], run[:, :-1] + run[:, 1:], run[:, -1:]], 1)
            ends /= np.maximum(np.linalg.norm(ends, axis=2), 1e-9)[..., None]
            half = lambda q: (q[:, :3] + q[:, 3:]) / 2
            vm, nm, um = half(v) + ((ends[:, :-1] - ends[:, 1:]).reshape(-1, 3) * L / 8)[:, None], half(nn), half(U)
            v, U = (np.concatenate([np.concatenate([q[:, :3], m], 1), np.concatenate([m, q[:, 3:]], 1)]) for q, m in ((v, vm), (U, um)))
            nn = np.concatenate([np.concatenate([nn[:, :3], nm], 1), np.concatenate([nm, nn[:, 3:]], 1)])
            nn /= np.maximum(np.linalg.norm(nn, axis=2), 1e-9)[..., None]
            tint, bloom = np.tile(tint, (2, 1)), np.tile(bloom, 2)
        if bloom.any() and fruit and fruit != "truss":  # round: as sixteen patches of three by two corners, wearing the middle of its picture
            b = np.nonzero(bloom)[0]
            r = wide[b] * .47
            xh, yh = x[b] / L[b], y[b] / np.linalg.norm(y[b], axis=1)[:, None]
            mid, zh = at[b] + x[b] - xh * r, np.cross(xh, yh)
            lon, lat = (np.array(q, float) for q in zip(*[(m + e, w + h) for m in (0, 2, 4, 6) for w in range(4) for h in (0, 1) for e in (0, 1, 2)]))
            lon, lat = lon / 8 * 2 * np.pi, lat / 4 * np.pi
            ball = np.column_stack([np.cos(lat), np.sin(lat) * np.cos(lon), np.sin(lat) * np.sin(lon)])
            way = np.einsum("kj,jni->nki", ball, np.stack([xh, yh, zh])).reshape(len(b) * 16, 6, 3)
            spot = np.stack([(3 + .5 + ball[:, 1] * .3) / 4, (3 + .5 - ball[:, 0] * .3 + .08) / 4], 1)  # fruit is the last picture of a sheet
            spot[:, 0] = (spot[:, 0] + j) / len(s["twigs"])
            leafy = ~bloom
            v = np.concatenate([v[leafy], np.repeat(mid, 16, 0)[:, None] + way * np.repeat(r, 16, 0)[:, None]])
            nn, U = np.concatenate([nn[leafy], way]), np.concatenate([U[leafy], np.tile(spot.reshape(16, 6, 2), (len(b), 1, 1))])
            tint, bloom = np.concatenate([tint[leafy], np.repeat(tint[b], 16, 0)]), np.repeat([False, True], [leafy.sum(), len(b) * 16])
        elif bloom.any():  # a truss of flowers has no flat side: a second picture of it stands across the first
            b = np.nonzero(bloom)[0]
            y2 = z[b] * wide[b]
            v = np.concatenate([v, np.stack([at[b] - y2 / 2, at[b], at[b] + y2 / 2, at[b] + x[b] - y2 / 2, at[b] + x[b], at[b] + x[b] + y2 / 2], 1)])
            nn, U, tint = np.concatenate([nn, nn[b]]), np.concatenate([U, U[b]]), np.concatenate([tint, tint[b]])
            bloom = np.concatenate([bloom, bloom[b]])
        B.append(np.repeat(bloom, 6))
        P.append(v.reshape(-1, 3)); N.append(nn.reshape(-1, 3)); T.append(U.reshape(-1, 2)); C.append(np.repeat(np.column_stack([tint, np.ones(len(tint))]), 6, 0))
        for shoot in t["wood"][:9 if most >= 100_000 else 5]:
            WP.append(foot[:, None] + np.einsum("nij,kj->nki", M, shoot[:, :3]))
            WT.append((shoot[:, 3] * [1, 1, .9, .35])[None] * np.linalg.norm(M[:, :, 1], axis=1)[:, None])
    q = np.arange(sum(len(p) for p in P) // 6)[:, None] * 6
    tri = np.concatenate([q + [0, 4, 1], q + [0, 3, 4], q + [1, 5, 2], q + [1, 4, 5]], 1).reshape(-1, 3)
    if back is not None:  # a leaf whose two sides differ is two leaves, back to back, each seen from its own side only
        n6 = len(tri) // 4 * 6
        tri = np.vstack([tri, tri[:, ::-1] + n6])
        P.append(np.vstack(P) - np.vstack(N) * .0006)  # not in one place, or a renderer that knows no culling would show now one, now the other
        T.append(np.vstack(T))
        N.append(-np.vstack(N))
        under = np.vstack(C).copy()
        most = np.maximum(back, 1)
        for c, b in zip(C, B):
            c[~b, :3] /= most
        under[~np.concatenate(B), :3] *= np.asarray(back) / most
        C.append(under)
    leaf = dict(tri=tri, POSITION=np.vstack(P).astype(np.float32), NORMAL=np.vstack(N).astype(np.float32), TEXCOORD_0=np.vstack(T).astype(np.float32), COLOR_0=(np.vstack(C) * 255 + .5).astype(np.uint8))
    p, r = np.vstack(WP), np.vstack(WT)  # three-sided, which is as round as a twig looks
    d = np.gradient(p, axis=1)
    d /= np.maximum(np.linalg.norm(d, axis=2), 1e-9)[..., None]
    a = np.cross(d, [.31, .2, .93])
    a /= np.maximum(np.linalg.norm(a, axis=2), 1e-9)[..., None]
    b = np.cross(d, a)
    ring = np.stack([a * np.cos(w) + b * np.sin(w) for w in (0, 2.0944, 4.1888)], 2)
    base = np.arange(len(p))[:, None, None] * 12 + np.array([[o * 3 + e, o * 3 + (e + 1) % 3, o * 3 + 3 + e, o * 3 + (e + 1) % 3, o * 3 + 3 + (e + 1) % 3, o * 3 + 3 + e] for o in range(3) for e in range(3)])[None]
    twig = dict(tri=base.reshape(-1, 3), POSITION=(p[:, :, None] + ring * r[:, :, None, None]).reshape(-1, 3).astype(np.float32), NORMAL=ring.reshape(-1, 3).astype(np.float32))
    return leaf, twig


def glb(ident: str, out: Path, which: int = 0, sprays: int | None = None, leaves: int = 130_000) -> int:
    """One tree as a .glb that Blender, Unity, Unreal, Godot or three.js opens: every leaf by itself, folded and cut out, and wood in
    photographed bark. `leaves` is the most it may have, `sprays` the most twigs; those that stay grow to cover for the rest. How many triangles it has."""
    from .gltf import Glb
    a, s, g = assets()[ident], read(ident, which), Glb()
    if sprays and sprays < len(s["cards"]["middle"]):
        grow = (len(s["cards"]["middle"]) / sprays) ** .44
        s["cards"] = {k: v[:sprays] * (grow if k in ("breadth", "length", "depth") else 1) for k, v in s["cards"].items()}
    wear = g.material("Leaves", g.texture(pictures(ident), "Leaves"), rough=round(float(np.clip(.72 - .55 * a.get("gloss", .35), .28, .70)), 2), cut=True, both=not a.get("backs"))
    g.doc["materials"][wear]["normalTexture"] = dict(index=g.texture(relief(ident), "Leaf relief", quality=88), scale=1.0)
    back = np.array(a.get("under", (1, 1, 1)))
    leaf, twig = _leaves(s, np.random.default_rng(7), leaves, back if a.get("backs") else None, a.get("fruit", False))
    meshes = [(leaf, wear), (twig, g.material("Twigs", colour=tuple(np.round(a["twig"], 4).tolist()), rough=.9))]
    colour, lean, metres = bark(ident)
    skin = g.material("Bark", g.texture(colour, "Bark", repeat=True), rough=.92)
    g.doc["materials"][skin]["normalTexture"] = dict(index=g.texture(lean, "Bark relief", repeat=True, quality=92))
    most, up = _palest(a), a.get("upper", [*a["bark"][0], 1])
    tone = dict(foot=np.array(a["bark"][0]) / most, above=np.array(up[:3]) / most, y=up[3] * a["h"], pale="upper" in a, twig=np.array(a["twig"]) / most, slim=a.get("slim", .024))
    from PIL import Image
    small = (np.asarray(colour.resize((48, max(8, 48 * colour.height // colour.width)), Image.Resampling.BOX), float) / 255) ** 2.2
    tone["stains"] = ndimage.gaussian_filter(small, (1.5, 1.5, 0), mode="wrap") + 1e-3
    flute, foot = a.get("flute", .03), float(np.median(s["tubes"][0][1]))
    young = [t for t in s["tubes"][1:] if t[1].max() < YOUNG]  # these have not cracked yet: the same bark, all but smooth
    meshes.append((_wood([s["tubes"][0], *(t for t in s["tubes"][1:] if t[1].max() >= YOUNG)], metres, flute, foot, tone), skin))
    if young:
        even = Image.blend(colour, Image.new("RGB", colour.size, tuple(np.asarray(colour).reshape(-1, 3).mean(0).astype(int).tolist())), .45).resize((256, max(1, 256 * colour.height // colour.width)))
        smooth = g.material("Young bark", g.texture(even, "Young bark", repeat=True), rough=.85)
        g.doc["materials"][smooth]["normalTexture"] = dict(index=g.doc["materials"][skin]["normalTexture"]["index"], scale=.5)
        meshes.append((_wood(young, metres, flute, foot, tone, trunk=False), smooth))
    g.node(f"{a['name']} ({a['latin']})", None, [g.primitive(m.pop("tri"), w, **m) for m, w in meshes if len(m["POSITION"])])
    g.doc["asset"]["copyright"] = "CC0 1.0. Bark from photographs by Poly Haven (CC0)"
    g.write(Path(out))
    return sum(g.doc["accessors"][p["indices"]]["count"] // 3 for p in g.doc["meshes"][0]["primitives"])
