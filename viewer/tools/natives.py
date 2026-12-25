#!/usr/bin/env python3
"""Bake photocopy/sources/natives.xz: where each species of the flora tables is native, and where people brought it, by Kew.

  git clone --depth 1 https://github.com/matildabrown/rWCVPdata    # the World Checklist of Vascular Plants, Kew (CC BY 4.0), as R data
  python viewer/tools/natives.py rWCVPdata

Run it again after adding a species. It prints every name Kew does not have; tests/test_flora.py says which species stand in a
flora where Kew has them nowhere.

What comes out is one lzma stream: a line of JSON with the grid's size, the 369 botanical countries' codes and names, for each
species its accepted name, where it is native and where introduced, and its cousins; then the grid itself, packed as in
ecoregions.py. A cousin takes a species' place where its flora goes on into a country that the species does not reach: of the
same genus, life form and climate, native there, and of those the one found through the most of that flora.
"""
import bz2
import gzip
import json
import lzma
import re
import struct
import sys
from pathlib import Path

import numpy as np
from affine import Affine
from rasterio.features import rasterize

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from photocopy import flora  # noqa: E402
from photocopy.sources import ecoregions  # noqa: E402

CELL = .1
OUT = ROOT / "photocopy" / "sources" / "natives.xz"
FLOWERS = {q.latin for q in flora.catalogue() if q.flowers}
RANK = ["Accepted", "Artificial Hybrid", "Synonym", "Unplaced", "Orthographic", "Illegitimate", "Misapplied", "Invalid"]
# names several authors gave to different plants: the one that is meant
MEANT = {"Crinum angustifolium": "Crinum arenarium", "Alnus viridis": "Alnus alnobetula", "Salix fragilis": "Salix × fragilis", "Prunus dulcis": "Prunus amygdalus",
         "Prunus orientalis": "Prunus argentea", "Betula rotundifolia": "Betula glandulosa", "Calamagrostis effusa": "Paramochloa effusa", "Rhus trilobata": "Rhus aromatica",
         "Acantholimon echinus": "Acantholimon ulicinum", "Senecio magellanicus": "Culcitium magellanicum", "Populus nigra 'Italica'": "Populus nigra"}

# where Kew's list is silent, or was not asked again, and another published source is not: native in, brought to, says who
ALSO = {"Apodasmia similis": ("NZN NZS CTM", "", "New Zealand Plant Conservation Network"),
        "Hilaria rigida": ("CAL NEV ARI UTA", "", "USDA Forest Service, Fire Effects Information System"),
        "Lupinus nootkatensis": ("", "ICE", "Natural Science Institute of Iceland"),
        "Prosopis pallida": ("", "HAW", "USDA Forest Service, Silvics of North America"),
        "Rhizophora mucronata": ("MDG", "", "WWF, Madagascar mangroves ecoregion")}

# genera whose members look too little alike to stand in for each other, and those whose flowers all have one colour
MIXED = {"Euphorbia", "Senecio", "Solanum", "Aloe", "Astragalus", "Acacia", "Salvia", "Vachellia", "Hibiscus", "Dracaena"}
ALIKE = set("""Achillea Anthemis Eriophorum Leontopodium Dryas Epilobium Campanula Caltha Trollius Taraxacum Ranunculus Lupinus Geranium Leucanthemum
Helianthus Solidago Oenothera Argemone Lavandula Thymus Echium Myosotis Eritrichium Hypochaeris Arnica Symphyotrichum Eschscholzia Sphaeralcea""".split())


class R:
    """Just enough of R's own file format (version 2, big-endian) to read a data frame. Of a frame's columns only `keep` is kept."""

    def __init__(self, path: Path, keep=None):
        raw = path.read_bytes()
        self.b = (lzma if raw[:1] == b"\xfd" else bz2 if raw[:2] == b"BZ" else gzip).decompress(raw)
        self.o, self.refs, self.keep = 19, [], keep
        assert self.b[:7] == b"RDX2\nX\n", f"{path} is not what it was"

    def ints(self, n):
        self.o += 4 * n
        return struct.unpack_from(f">{n}i", self.b, self.o - 4 * n)

    def words(self, n, keep=True):
        b, o, seen, out = self.b, self.o, {}, []
        at = struct.Struct(">i").unpack_from
        for _ in range(n):
            m = at(b, o + 4)[0]
            o += 8
            if m > 0:
                if keep:
                    s = b[o:o + m]
                    out.append(seen.get(s) or seen.setdefault(s, s.decode()))
                o += m
            elif keep:
                out.append("")
        self.o = o
        return out

    def item(self, depth=0, column=None):
        flags, = self.ints(1)
        kind, attr, tag = flags & 255, flags >> 9 & 1, flags >> 10 & 1
        if kind == 254:
            return None
        if kind == 255:
            return self.refs[(flags >> 8 or self.ints(1)[0]) - 1]
        if kind == 1:
            self.refs.append(self.words(1)[0])
            return self.refs[-1]
        if kind == 2:  # a pairlist, link by link
            out = {}
            while kind == 2:
                extra = self.item(9) if attr else None  # noqa: F841
                key = self.item() if tag else None
                out[key] = self.item(depth)
                flags, = self.ints(1)
                kind, attr, tag = flags & 255, flags >> 9 & 1, flags >> 10 & 1
            return out
        if kind == 22:  # a pointer into a program long gone
            self.refs.append(None)
            return [self.item(9), self.item(9), self.item(9) if attr else None]
        n, = self.ints(1)
        if kind == 16:
            v = self.words(n, column is None or self.keep is None or column in self.keep)
        elif kind in (10, 13):
            v = np.frombuffer(self.b, ">i4", n, self.o)
            self.o += 4 * n
        elif kind == 14:
            v = np.frombuffer(self.b, ">f8", n, self.o)
            self.o += 8 * n
        elif kind == 19:
            v = [self.item(depth + 1, i if depth == 0 else None) for i in range(n)]
        else:
            raise ValueError(f"R type {kind}")
        more = self.item(9) if attr else {}
        if kind == 14 and "dim" in more:
            v = v.reshape(tuple(more["dim"])[::-1]).T
        return dict(zip(more["names"], v)) if depth == 0 and "names" in more else v


def table(path: Path, *keep: int) -> dict:
    return next(iter(R(path, set(keep) or None).item().values()))


def wanted() -> dict[str, set]:
    """Every latin name of the tables, and the floras each part puts it in."""
    out: dict[str, set] = {}
    add = lambda latin, part, home: out.setdefault(latin, set()).add((part, home))
    for q in flora.catalogue():
        for f in q.floras:
            add(q.latin, "plants", f)
    for f, w in flora.woods().items():
        for t in w["land"] + w["river"]:
            add(t.latin, "trees", f)
    for k, w in flora.towns().items():
        for t in w:
            add(t.latin, "towns", k)
    for *_, w in flora._cities():
        for t in w:
            add(t.latin, "towns", "cities")
    for f in flora.floras().values():
        add(flora.swards()[f.sward]["latin"], "grass", f.name)
    for realm in {r.realm for r in ecoregions.regions()}:
        for q in flora.reeds(realm):
            if q["latin"]:
                add(q["latin"], "reeds", realm)
    return out


def spread(grid: np.ndarray, codes: list[str]) -> dict[str, dict[str, float]]:
    """For each flora, how its land is shared out among the botanical countries. One above the trees goes by the land below it."""
    cell, ny, nx, starts, to, names = ecoregions._map()
    eco = np.repeat(np.r_[np.uint16(0), to], np.diff(np.r_[0, starts, ny * nx])).reshape(ny, nx)
    k = round(CELL / cell)
    eco = eco[k // 2::k, k // 2::k]
    n = np.zeros((len(names) + 1, len(codes) + 1))
    np.add.at(n, (eco, grid), np.cos(np.radians(90 - (np.arange(len(eco)) + .5) * CELL))[:, None] * np.ones(eco.shape))
    low, high = ({f: np.zeros(len(codes) + 1) for f in flora.floras()} for _ in range(2))
    for i, r in enumerate(names):
        for f, (a, b, *_) in flora._homes()[r.name]:
            low[f] += max(a, b) * n[i + 1]
            high[flora.floras()[f].high] += max(a, b) * n[i + 1]
    out = {}
    for f in low:
        v = (low[f] if low[f].any() else high[f])[1:]
        out[f] = {codes[i]: float(v[i] / v.sum()) for i in np.flatnonzero(v)} if v.any() else {}
    return out


def cousins(latin: str, right: str, homes: dict, lands: dict[str, float], kin: list, native: dict, part: set) -> dict[str, str]:
    """{cousin: the countries it stands in for this species in}. kin: (id, name, life form, climate) of its genus, itself among them."""
    genus = right.split()[0]
    me = next(((form, climate) for _, s, form, climate in kin if s == " ".join(right.split()[:2])), None)
    if not me or genus in MIXED or part == {"towns"} or (latin in FLOWERS and genus not in ALIKE):
        return {}
    kind = lambda form: {w for w in ("tree", "shrub", "perennial", "annual", "geophyte", "bamboo", "climb", "liana", "succulent", "epiphyt") if w in form}
    fits = [(i, s) for i, s, form, climate in kin if climate == me[1] and s != right and "\u00d7" not in s and kind(form) & kind(me[0])
            and not (kind(form) ^ kind(me[0])) & {"climb", "liana", "succulent", "epiphyt"} and ("trees" not in part or "tree" in form)]
    wide = sorted(((-sum(lands.get(c, 0) for c in native.get(i, ())), s, i) for i, s in fits))
    out: dict[str, list] = {}
    for c, much in lands.items():
        if much > .004 and c not in homes[0] and c not in homes[1]:
            best = next((s for score, s, i in wide if score and c in native.get(i, ())), None)
            if best:
                out.setdefault(best, []).append(c)
    return {s: " ".join(sorted(cs)) for s, cs in out.items()}


def spellings(latin: str) -> list[str]:
    """How Kew would write it."""
    s = re.sub(r" x ", " × ", re.sub(r" hybrids$", "", latin))
    w = s.split()
    if len(w) == 3 and "×" not in w:
        return [f"{w[0]} {w[1]} {r} {w[2]}" for r in ("subsp.", "var.", "f.")]
    return [s] if "×" in w else [s, " ".join([w[0], "×", *w[1:]])]


def main():
    data = Path(sys.argv[1]) / "data"
    n = table(data / "wcvp_names.rda", 2, 3, 19, 20, 21)
    ids, right = n["plant_name_id"].astype(int), np.nan_to_num(n["accepted_plant_name_id"]).astype(int)
    name = dict(zip(ids.tolist(), n["taxon_name"]))
    names = sorted(wanted())
    ask = {s for latin in names for s in spellings(MEANT.get(latin, latin))}
    rows: dict[str, list] = {}
    for s, status, i, a in zip(n["taxon_name"], n["taxon_status"], ids.tolist(), right.tolist()):
        if s in ask:
            rows.setdefault(s, []).append((RANK.index(status) if status in RANK else 9, a or i))
    found = {}
    for latin in names:
        hits = next((rows[s] for s in spellings(MEANT.get(latin, latin)) if s in rows), None)
        if not hits:
            print(f"Kew has no {latin}")
            continue
        best = {i for r, i in hits if r == min(hits)[0]}
        if len(best) > 1:
            print(f"{latin} could be {', '.join(name[i] for i in best)}: say which in MEANT")
        found[latin] = min(best)
    d = table(data / "wcvp_distributions.rda", 6)
    pid = d["plant_name_id"].astype(int)
    sure = (d["extinct"] == 0) & (d["location_doubtful"] == 0)
    homes: dict[int, tuple] = {i: ([], []) for i in found.values()}
    for k in np.flatnonzero(np.isin(pid, list(homes)) & sure):
        homes[pid[k]][int(d["introduced"][k])].append(d["area_code_l3"][k])
    also = lambda s, k: ALSO.get(s, ("", "", ""))[k].split()
    homes = {s: [{*homes[i][k], *also(s, k)} - {""} for k in (0, 1)] for s, i in found.items()}

    m = table(data / "wgsrpd3.rda")
    codes = sorted(set(m["LEVEL3_COD"]))
    called = dict(zip(m["LEVEL3_COD"], m["LEVEL3_NAM"]))
    nx, ny = round(360 / CELL), round(180 / CELL)
    at, grids = Affine(CELL, 0, -180, 0, -CELL, 90), []
    ring = lambda q: np.asarray(q, float)
    rings = lambda g: [[ring(q) for q in g]] if isinstance(g[0], np.ndarray) else [[ring(q) for q in p] for p in g]
    land = [(dict(type="Polygon", coordinates=p), codes.index(c) + 1) for c, g in zip(m["LEVEL3_COD"], m["geometry"]) for p in rings(g)]
    for touched in (False, True):
        grids.append(rasterize(land, (ny, nx), transform=at, all_touched=touched, dtype=np.uint16))
    grid = np.where(grids[0] > 0, *grids)

    kin: dict[str, list] = {}
    genera = {name[i].split()[0] for i in found.values()}
    for s, status, rank, form, climate, i in zip(n["taxon_name"], n["taxon_status"], n["taxon_rank"], n["lifeform_description"], n["climate_description"], ids.tolist()):
        if status == "Accepted" and rank == "Species" and s.split(" ", 1)[0] in genera:
            kin.setdefault(s.split(" ", 1)[0], []).append((i, s, form, climate))
    native: dict[int, set] = {i: set() for v in kin.values() for i, *_ in v}
    for k in np.flatnonzero(np.isin(pid, list(native)) & sure & (d["introduced"] == 0)):
        native[pid[k]].add(d["area_code_l3"][k])
    parts, shares = wanted(), spread(grid, codes)
    species = {}
    for s, i in found.items():
        lands: dict[str, float] = {}
        for part, f in parts[s]:
            for c, much in (shares.get(f, {}) if part in ("plants", "trees", "grass") else {}).items():
                lands[c] = lands.get(c, 0) + much
        near = cousins(s, name[i], homes[s], lands, kin.get(name[i].split()[0], []), native, {p for p, _ in parts[s]})
        species[s] = [name[i] if name[i] != s else "", *(" ".join(sorted(v)) for v in homes[s]), near]

    flat = grid.ravel()
    new = np.diff(flat, prepend=np.uint16(0)) != 0
    head = json.dumps(dict(cell=CELL, shape=[ny, nx], lands=[[c, called[c]] for c in codes], species=species), ensure_ascii=False, separators=(",", ":")).encode() + b"\n"
    OUT.write_bytes(lzma.compress(head + np.packbits(new).tobytes() + flat[new].astype("<u2").tobytes(), preset=9 | lzma.PRESET_EXTREME))
    print(f"{len(species)} of {len(names)} species, {len({c for v in species.values() for c in v[3]})} cousins, {len(codes)} botanical countries, {OUT.stat().st_size / 1e3:.0f} kB in {OUT}")


if __name__ == "__main__":
    main()
