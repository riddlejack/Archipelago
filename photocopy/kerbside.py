"""Street trees: the ones the map knows, by name where it says, and rows of what each country plants where it does not.

OpenStreetMap has single trees in most cities, and many towns gave it their own registers: Paris, Vienna and Lisbon name the
kind, and often the height, the crown and the girth of the trunk. Those stand where the map has them. Trees the laser or the canopy map
saw beside a road are lined up behind the kerb, one kind to a street: the kind its named trees have, or else one that the
country plants. To change what a country plants, edit STREETS.
"""

from __future__ import annotations

import re

import numpy as np

from . import trees
from .trees import (ASPEN, CHERRY, COTTONWOOD, CYPRESS, ELM, EUCALYPTUS, FIG, GINKGO, JACARANDA, LIME, LOCUST, NAMES, OAK, OLIVE, ORANGE, PALM, PINE, PLANE, SHAPE, SPRUCE,
                    TROPICAL, UMBRELLA, WILLOW)

# botanists' names, by the shape that stands for them
GENUS = {
    PLANE: "platanus", LIME: "tilia corylus carpinus ostrya", LOCUST: "gleditsia robinia sophora styphnolobium acacia vachellia fraxinus ailanthus koelreuteria melia azadirachta sorbus cercidiphyllum gymnocladus pistacia schinus moringa",
    CHERRY: "prunus pyrus malus crataegus amelanchier cercis lagerstroemia eriobotrya cornus morus ficuscarica plumeria handroanthus tabebuia syringa",
    JACARANDA: "jacaranda tipuana samanea albizia delonix peltophorum caesalpinia poincianella pterocarpus enterolobium ceiba leucaena prosopis tamarindus erythrina",
    FIG: "ficus cinnamomum magnolia metrosideros laurus schefflera brachychiton mangifera ceratonia castanopsis lithocarpus camphora syzygium monoon polyalthia mimusops lophostemon",
    ORANGE: "citrus ligustrum nerium photinia arbutus buxus ilex osmanthus punica hibiscus camellia", GINKGO: "ginkgo liquidambar", ELM: "ulmus zelkova celtis pterocarya aphananthe",
    OAK: "quercus acer aesculus fagus castanea juglans liriodendron catalpa paulownia carya nyssa", COTTONWOOD: "populus", ASPEN: "betula alnus", PALM: "phoenix washingtonia trachycarpus cocos roystonea syagrus chamaerops sabal howea arecaceae livistona archontophoenix adonidia butia",
    CYPRESS: "cupressus juniperus thuja cupressocyparis platycladus chamaecyparis", SPRUCE: "picea abies pseudotsuga metasequoia taxodium sequoia sequoiadendron cedrus tsuga larix cryptomeria araucaria taxus", PINE: "pinus",
    OLIVE: "olea elaeagnus tamarix", EUCALYPTUS: "eucalyptus corymbia melaleuca casuarina grevillea callistemon agonis", TROPICAL: "swietenia terminalia khaya tectona artocarpus hevea shorea dipterocarpus spathodea bombax lagunaria", WILLOW: "sambucus",
}
KIND = {g: k for k, names in GENUS.items() for g in names.split()}
SPOKEN = {"plane": PLANE, "lime": LIME, "linden": LIME, "oak": OAK, "maple": OAK, "chestnut": OAK, "pine": PINE, "palm": PALM, "cherry": CHERRY, "olive": OLIVE, "orange": ORANGE, "elm": ELM, "birch": ASPEN, "poplar": COTTONWOOD, "cypress": CYPRESS,
          "ash": LOCUST, "fig": FIG, "banyan": FIG, "gum": EUCALYPTUS}


def _s(**share) -> dict:
    return {NAMES.index(k): v for k, v in share.items()}


TENDER = np.isin(np.arange(len(NAMES)), (PALM, ORANGE, OLIVE, JACARANDA, FIG, TROPICAL, EUCALYPTUS))  # what hard frost kills

# What lines the streets, in shares, from town tree registers and what such streets are known for.
_LIMES = _s(lime=.36, oak=.34, plane=.09, locust=.08, aspen=.06, cherry=.07)
_NORTH = _s(lime=.38, oak=.24, aspen=.22, cherry=.12, elm=.04)
_LEVANT = _s(plane=.25, orange=.25, locust=.15, lime=.07, cypress=.06, palm=.10, olive=.07, elm=.05)
_ROMAN = _s(plane=.26, lime=.18, locust=.14, umbrella=.12, elm=.09, orange=.09, cherry=.08, cypress=.04)
_MAGHREB = _s(orange=.28, fig=.32, palm=.24, jacaranda=.10, plane=.06)
_WET_TROPICS = _s(jacaranda=.34, fig=.22, tropical=.26, palm=.18)
_INDIA = _s(fig=.42, jacaranda=.20, locust=.18, tropical=.14, palm=.06)
_GULF = _s(palm=.62, locust=.16, fig=.18, olive=.04)
STREETS = {
    "FR": _s(plane=.42, lime=.17, oak=.17, locust=.11, elm=.06, cherry=.07), "MC": _MAGHREB, "GB": _s(plane=.30, lime=.18, oak=.19, cherry=.17, aspen=.10, locust=.06), "IE": _s(lime=.25, plane=.12, oak=.26, cherry=.20, aspen=.17),
    "DE": _LIMES, "AT": _s(oak=.36, lime=.26, plane=.09, locust=.17, elm=.05, cherry=.07), "CH": _s(plane=.24, lime=.24, oak=.30, locust=.10, cherry=.12), "CZ": _LIMES, "SK": _LIMES, "PL": _s(lime=.38, oak=.34, locust=.09, aspen=.08, cherry=.11), "HU": _s(lime=.24, elm=.18, locust=.24, plane=.12, oak=.22),
    "NL": _s(lime=.25, elm=.27, plane=.15, oak=.18, locust=.08, cherry=.07), "BE": _s(lime=.32, plane=.20, oak=.25, cherry=.15, elm=.08), "LU": _LIMES, "DK": _s(lime=.42, oak=.20, plane=.10, cherry=.15, elm=.13), "SE": _NORTH, "NO": _NORTH, "FI": _NORTH, "IS": _s(aspen=.6, cherry=.2, spruce=.2), "EE": _NORTH, "LV": _NORTH, "LT": _NORTH,
    "RU": _s(lime=.34, cottonwood=.22, oak=.18, aspen=.18, elm=.08), "BY": _LIMES, "UA": _s(oak=.38, lime=.28, cottonwood=.14, locust=.20), "MD": _s(oak=.30, lime=.32, locust=.26, cottonwood=.12), "RO": _s(lime=.38, oak=.22, locust=.26, plane=.14), "BG": _s(lime=.36, oak=.26, plane=.14, locust=.24), "RS": _s(plane=.24, lime=.34, oak=.24, locust=.18),
    "IT": _ROMAN, "SM": _ROMAN, "VA": _ROMAN, "SI": _s(lime=.40, oak=.28, plane=.18, cherry=.14), "HR": _s(plane=.22, elm=.22, lime=.16, pine=.12, palm=.10, cypress=.08, olive=.10), "BA": _s(lime=.42, oak=.28, plane=.18, cherry=.12), "ME": _s(plane=.22, elm=.22, palm=.20, orange=.12, cypress=.12, oak=.12), "AL": _s(plane=.22, lime=.20, pine=.18, palm=.14, orange=.14, locust=.12), "MK": _s(plane=.38, lime=.34, oak=.28),
    "ES": _s(plane=.34, elm=.13, orange=.12, locust=.14, fig=.08, palm=.08, jacaranda=.05, cherry=.06), "PT": _s(plane=.24, elm=.26, jacaranda=.14, lime=.14, orange=.07, palm=.05, locust=.10), "GI": _MAGHREB, "MT": _s(fig=.30, olive=.15, orange=.25, palm=.15, pine=.15), "GR": _s(orange=.36, elm=.08, olive=.12, plane=.10, locust=.18, cypress=.06, palm=.10), "CY": _s(fig=.25, orange=.25, palm=.18, jacaranda=.16, olive=.16),
    "TR": _LEVANT, "GE": _s(plane=.36, lime=.18, locust=.18, pine=.10, cypress=.06, oak=.12), "AM": _s(plane=.42, elm=.12, locust=.22, cottonwood=.14, oak=.10), "AZ": _s(plane=.24, pine=.24, olive=.18, locust=.20, cypress=.14), "IR": _s(plane=.50, locust=.22, elm=.16, pine=.12), "IQ": _GULF, "SY": _LEVANT, "LB": _s(fig=.32, palm=.18, jacaranda=.16, orange=.16, cypress=.18), "JO": _s(olive=.30, pine=.24, cypress=.20, fig=.16, palm=.10), "IL": _s(fig=.38, jacaranda=.20, palm=.16, olive=.12, orange=.14), "PS": _LEVANT,
    "MA": _MAGHREB, "DZ": _MAGHREB, "TN": _MAGHREB, "LY": _MAGHREB, "EG": _s(fig=.62, palm=.20, jacaranda=.18), "AE": _GULF, "SA": _GULF, "QA": _GULF, "KW": _GULF, "BH": _GULF, "OM": _GULF, "YE": _GULF, "UZ": _s(plane=.38, elm=.20, cottonwood=.18, locust=.24), "KZ": _s(elm=.30, cottonwood=.24, oak=.22, aspen=.12, spruce=.12), "TJ": _s(plane=.58, elm=.18, locust=.24), "KG": _s(elm=.32, cottonwood=.22, oak=.26, aspen=.20), "MN": _s(elm=.4, cottonwood=.4, spruce=.2),
    "JP": _s(ginkgo=.27, cherry=.24, elm=.22, oak=.12, fig=.09, plane=.06), "KR": _s(ginkgo=.38, cherry=.22, elm=.14, plane=.18, pine=.08), "KP": _s(ginkgo=.4, willow=.0, plane=.3, cherry=.3), "TW": _s(fig=.44, jacaranda=.18, elm=.14, palm=.10, tropical=.14), "HK": _s(fig=.50, jacaranda=.18, tropical=.20, palm=.12), "MO": _s(fig=.60, jacaranda=.15, palm=.25),
    "IN": _INDIA, "PK": _INDIA, "BD": _INDIA, "NP": _s(fig=.30, jacaranda=.28, eucalyptus=.12, cherry=.30), "BT": _s(cypress=.35, cherry=.35, cottonwood=.3), "LK": _WET_TROPICS, "MV": _s(palm=.46, fig=.24, tropical=.30), "SG": _s(jacaranda=.44, tropical=.26, fig=.14, palm=.16), "MY": _WET_TROPICS, "ID": _WET_TROPICS, "TH": _WET_TROPICS, "VN": _s(tropical=.48, jacaranda=.28, fig=.18, palm=.06), "PH": _WET_TROPICS, "KH": _WET_TROPICS, "LA": _WET_TROPICS, "MM": _WET_TROPICS,
    "NZ": _s(plane=.22, lime=.14, cherry=.24, fig=.24, oak=.16), "ZA": _s(jacaranda=.30, plane=.22, oak=.20, locust=.12, fig=.10, palm=.06), "NA": _s(palm=.4, locust=.35, jacaranda=.25), "KE": _s(jacaranda=.42, eucalyptus=.14, fig=.18, tropical=.18, palm=.08), "ET": _s(jacaranda=.34, eucalyptus=.26, palm=.18, fig=.22),
    "AR": _s(locust=.36, plane=.18, lime=.10, jacaranda=.13, fig=.12, elm=.05, orange=.06), "UY": _s(plane=.34, locust=.30, elm=.14, jacaranda=.12, oak=.10), "PY": _s(jacaranda=.46, orange=.24, tropical=.18, palm=.12), "CL": _s(plane=.30, locust=.30, jacaranda=.06, elm=.12, cherry=.14, ginkgo=.08), "BR": _s(jacaranda=.36, fig=.18, tropical=.22, palm=.14, cherry=.10), "MX": _s(jacaranda=.22, fig=.30, locust=.22, palm=.10, orange=.08, eucalyptus=.08), "CU": _s(fig=.42, palm=.28, jacaranda=.20, tropical=.10),
    "CO": _s(fig=.30, locust=.18, eucalyptus=.10, palm=.12, tropical=.30), "PE": _s(fig=.38, locust=.20, palm=.16, jacaranda=.16, olive=.10), "EC": _s(fig=.24, palm=.26, locust=.24, jacaranda=.16, orange=.10), "BO": _s(jacaranda=.30, cottonwood=.20, eucalyptus=.20, locust=.30),
}


def planted(cc: str | None, lat: float, lon: float, town: np.ndarray, up: float = 0.0) -> np.ndarray:
    """The share of each species along streets in a country; where no table has it, what grows in its towns with the usual planted ones added.
    `up`, metres above the sea: 150 of them make a town as cool as one a degree further from the equator, and frost takes its palms."""
    a, q = abs(lat), STREETS.get(cc)
    cool = a + max(up - 300, 0) / 150
    if cc == "US":
        if lon < -115:
            q = _s(plane=.20, fig=.18, ginkgo=.12, cherry=.12, palm=.12, jacaranda=.08, elm=.08, eucalyptus=.05, locust=.05) if lat < 39 else _s(oak=.36, cherry=.26, locust=.12, plane=.10, lime=.10, ginkgo=.06)
        elif lat < 31:
            q = _s(oak=.42, palm=.34, fig=.12, jacaranda=.06, cherry=.06) if lat < 28.5 else _s(oak=.68, palm=.16, cherry=.16)
        elif lon < -100:
            q = _s(locust=.34, oak=.26, elm=.14, cottonwood=.10, cherry=.16) if cool > 36 else _s(locust=.42, palm=.24, elm=.18, olive=.16)
        else:
            q = _s(plane=.18, locust=.17, oak=.29, cherry=.14, lime=.08, elm=.08, ginkgo=.06) if lat > 36.5 else _s(oak=.55, cherry=.22, elm=.15, ginkgo=.08)
    elif cc == "CA":
        q = _s(oak=.44, cherry=.30, locust=.10, plane=.08, lime=.08) if lon < -115 else _s(oak=.40, locust=.24, lime=.16, elm=.10, ginkgo=.04, cherry=.06)
    elif cc == "AU":
        q = _s(plane=.42, elm=.26, eucalyptus=.16, oak=.08, cherry=.08) if a > 36.5 else _s(plane=.20, fig=.24, eucalyptus=.26, jacaranda=.18, cherry=.12) if a > 30 else _s(fig=.36, jacaranda=.22, palm=.18, eucalyptus=.16, tropical=.08)
    elif cc == "CN":
        q = _s(fig=.52, jacaranda=.18, palm=.14, tropical=.16) if lat < 25 else _s(fig=.34, plane=.30, ginkgo=.14, elm=.12, cherry=.10) if lat < 33.5 else _s(locust=.38, plane=.12, ginkgo=.16, cottonwood=.18, cherry=.10, elm=.06)
    elif cc == "ES" and lat < 38.2:
        q = _s(orange=.44, plane=.12, jacaranda=.12, fig=.10, palm=.12, locust=.10)
    elif cc == "IT" and lat < 41.3:
        q = _s(fig=.18, orange=.20, palm=.12, umbrella=.16, plane=.10, jacaranda=.08, elm=.08, locust=.08)
    elif cc == "FR" and lat < 44.2:
        q = _s(plane=.56, elm=.12, umbrella=.08, palm=.08, orange=.04, cypress=.06, locust=.06)
    w = np.zeros(len(NAMES))
    if q is None:
        w[:] = town
        w[[trees.SHRUB, trees.DRY, WILLOW]] = 0
        w = w / max(w.sum(), 1e-6)
        if a < 24:
            w[[FIG, JACARANDA]] += (.35, .30)
        else:
            w[[PLANE, LIME, LOCUST]] += (.22, .16, .12)
    else:
        for k, v in q.items():
            w[k] = v
    if cool > 45 > a and w[~TENDER].sum() > 0:
        w[TENDER] = 0
    return w / w.sum()


def _number(v) -> float | None:
    """Metres out of what somebody typed: "12", "12.5 m", "10-15", "40 ft"."""
    m = re.findall(r"\d+(?:[.,]\d+)?", str(v or ""))
    if not m:
        return None
    x = [float(q.replace(",", ".")) for q in m[:2]]
    x = sum(x) / len(x) if "-" in str(v) and len(x) == 2 else x[0]
    return x * .3048 if re.search(r"ft|'|feet", str(v)) else x


def known(tags: dict) -> int | None:
    """Which of our species a mapped tree is, from the names people gave it; None when they gave none."""
    for key in ("genus", "species", "taxon", "species:en", "genus:en", "taxon:family"):
        words = re.findall(r"[a-z]+", str(tags.get(key) or "").lower())
        if key == "genus" and words[:1] in (["pinus"], ["quercus"], ["prunus"]) and tags.get("species"):
            continue  # its species says more
        if not words:
            continue
        if words[:2] in (["pinus", "pinea"], ["pinus", "brutia"]) or "pinea" in words:
            return UMBRELLA
        if words[:2] == ["quercus", "ilex"] or words[:2] == ["quercus", "suber"]:
            return FIG
        if words[:2] == ["prunus", "laurocerasus"]:
            return ORANGE
        if words[0] in KIND:
            return KIND[words[0]]
        for q in words:
            if q in SPOKEN:
                return SPOKEN[q]
    return PALM if tags.get("leaf_type") == "palm" or tags.get("natural") == "palm" else None


def mapped(features: list) -> tuple[np.ndarray, np.ndarray]:
    """The map's own trees: rows of x, z, height, crown radius (NaN where it does not say), and a species or -1 each; -2 for one said to
    bear needles and no more."""
    rows, kinds, seen = [], [], set()
    for f in features:
        if f.props.get("subtype") != "tree" or f.geom.geom_type != "Point":
            continue
        t = dict(f.props.get("source_tags") or [])
        at = (round(f.geom.x * 2), round(f.geom.y * 2))
        if at in seen or t.get("denotation") == "stump":
            continue
        seen.add(at)
        k = known(t)
        h, wide, girth = _number(t.get("height")), _number(t.get("diameter_crown")), _number(t.get("circumference"))
        h = h if h and 1.5 < h < 60 else None
        if girth and girth > 12:  # centimetres
            girth /= 100
        usual = SHAPE[k if k is not None else OAK]
        if h is None and girth and .1 < girth < 9:  # trunks thicken steadily while height levels off
            h = float(usual[0] * 1.25 * (1 - np.exp(-1.15 * girth)))
        r = wide / 2 if wide and .8 < wide < 40 else None
        if h is None and r:
            h = float(np.clip(r / usual[1], 3, usual[0] * 1.3))
        rows.append((f.geom.x, f.geom.y, np.nan if h is None else h, np.nan if r is None else r))
        kinds.append(k if k is not None else -2 if t.get("leaf_type") == "needleleaved" else -1)
    return np.array(rows, float).reshape(-1, 4), np.array(kinds, int)


def streets(roads: list, M: np.ndarray, kind: np.ndarray, share: np.ndarray, rng) -> tuple[np.ndarray, np.ndarray]:
    """The kind each road is planted with, and the roads' own shares once the names on the map are counted in: a town's named trees say more
    about it than its country does."""
    import shapely
    named = np.isin(kind, np.arange(len(NAMES)))
    if named.sum() > 5:
        count = np.bincount(kind[named], minlength=len(NAMES)).astype(float)
        trust = min(1, named.sum() / 60) * .85
        share = share * (1 - trust) + count / count.sum() * trust
    pick = rng.choice(len(NAMES), len(roads), p=share / share.sum())
    if named.any():
        near = shapely.STRtree(shapely.points(M[named, 0], M[named, 1]))
        for i, (line, half) in enumerate(roads):
            q = near.query(line, predicate="dwithin", distance=half + 8)
            if len(q) > 2:
                pick[i] = np.bincount(kind[named][q]).argmax()
    return pick, share


def line_up(T: np.ndarray, roads: list, hard, pick: np.ndarray, share: np.ndarray, M: np.ndarray, kind: np.ndarray, rng) -> np.ndarray:
    """Trees on streets, made to stand as street trees do. The map's own (`M`, `kind`, from `mapped`) stand where it has them, as tall as
    something measured them there; others are lined up behind the kerb a car's length apart, one kind to a street, with trunks to walk under. What is
    lower than a van there is none. Rows of x, z, height, crown, kind; `roads` is pairs of a line and half its width, `hard` says where the ground
    is paved."""
    import shapely
    if not len(roads) and not len(M):
        return T
    keep, held = np.ones(len(T), bool), {}

    def free(x, z, gap):
        q = (int(x // 6), int(z // 6))
        return not any((x - u) ** 2 + (z - v) ** 2 < gap * gap for i in (-1, 0, 1) for j in (-1, 0, 1) for u, v in held.get((q[0] + i, q[1] + j), ()))

    def hold(x, z):
        held.setdefault((int(x // 6), int(z // 6)), []).append((x, z))

    tree = shapely.STRtree([r[0] for r in roads]) if len(roads) else None

    def behind(x, z, i, half, most):
        """A spot on a road, or a little way back from it, moved to stand just behind its kerb."""
        line = roads[i][0]
        at = line.project(shapely.Point(x, z))
        foot, ahead = np.array(line.interpolate(at).coords[0][:2]), np.array(line.interpolate(at + 1).coords[0][:2])
        off, along = np.array([x, z]) - foot, ahead - foot
        l = np.hypot(*off)
        off = off / l if l > .5 else np.array([-along[1], along[0]]) / max(np.hypot(*along), .01)
        return tuple(foot + off * (half + 1.0)) if l < half + .9 or half + 2.2 < l < half + most else (x, z)

    out = []
    if len(M):
        # what was measured there gives its height; a dot can be a crown's width out, a crown can belong to only one
        size = trees.full_size(np.where(kind < 0, OAK, kind), {"tall": .8}, rng)
        seen = shapely.STRtree(shapely.points(T[:, 0], T[:, 1])) if len(T) else None
        beside = tree.query_nearest(shapely.points(M[:, 0], M[:, 1]), max_distance=22, return_distance=True, all_matches=False) if tree else (np.zeros((2, 0), int), np.zeros(0))
        road = {a: (b, d) for a, b, d in zip(*beside[0], beside[1])}
        for i in range(len(M)):
            x, z, h, r = M[i]
            k, on = kind[i], road.get(i)
            if k == -2:
                k = rng.choice([PINE, SPRUCE, CYPRESS], p=[.5, .3, .2])
            if k < 0:
                k = pick[on[0]] if on and rng.random() < .85 else rng.choice(len(NAMES), p=share / share.sum())
            if seen is not None and len(q := seen.query(shapely.Point(x, z).buffer(4.5), predicate="intersects")):
                q = q[keep[q]]
                if len(q):
                    big = q[np.argmax(T[q, 2])]
                    if np.isnan(h) and T[big, 2] > 3:
                        h = T[big, 2]
                        r = T[big, 3] if np.isnan(r) else r
                    keep[q] = False
            if np.isnan(h):
                h = min(size[0][i] if kind[i] >= 0 else SHAPE[k, 0] * .7 * np.exp(rng.normal(0, .2)), 14)
            if np.isnan(r):
                r = h * SHAPE[k, 1]
            if on and on[1] < roads[on[0]][1] + 4 and h < 7 and k not in (PALM, CYPRESS):  # a young one behind a kerb is pruned slim, or nobody gets past it
                h = max(h, 4.8)
                r = min(r, .3 * h)
            if on and on[1] < roads[on[0]][1] + .5:
                x, z = behind(x, z, on[0], roads[on[0]][1], 0)
            if free(x, z, 2.2):
                hold(x, z)
                out.append((x, z, h, float(np.clip(r, .10 * h if k in (CYPRESS, PALM) else .17 * h, max(.55 * h, 2))), k))
    if len(T) and tree:
        i, d = tree.query_nearest(shapely.points(T[:, 0], T[:, 1]), max_distance=22, return_distance=True, all_matches=False)
        half = np.array([r[1] for r in roads])[i[1]]
        n = keep[i[0]] & (d < half + 6) & (hard(T[i[0], 0], T[i[0], 1]) | (d < half + .6))
        n, seg, half = i[0][n], i[1][n], half[n]
        keep[n] = False
        others = np.where(share > .04, share, 0)
        for a in np.argsort(-T[n, 2]):  # the tallest choose first
            x, z, h, c, _ = T[n[a]]
            if h < (3.2 if pick[seg[a]] in (ORANGE, CHERRY) else 4.6):
                continue
            x, z = behind(x, z, seg[a], half[a], 4)
            if not free(x, z, 6):
                continue
            hold(x, z)
            k = pick[seg[a]] if rng.random() < .88 else rng.choice(len(NAMES), p=others / others.sum())
            if h > SHAPE[k, 0] * 1.5:  # taller than its kind gets: it is another kind
                k = max(np.flatnonzero(others), key=lambda q: others[q] * (SHAPE[q, 0] * 1.4 > h) + 1e-3 * SHAPE[q, 0])
            out.append((x, z, min(h, 22), min(max(c, .22 * h), 6.5 if h > 7 else .32 * h), k))
    if not out:
        return T[keep]
    out = np.array(out, T.dtype if len(T) else np.float32)
    if tree:
        out = out[tree.query_nearest(shapely.points(out[:, 0], out[:, 1]), return_distance=True, all_matches=False)[1] > .5]
    return np.vstack([T[keep], out])
