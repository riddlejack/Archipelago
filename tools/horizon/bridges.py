"""Writes photocopy/farspans.json: where the great bridges of the world stand and how large they are, for photocopy/farspans.py.

    python tools/horizon/bridges.py DIR

DIR holds what two open databases answered (the questions stand below, `--ask` sends them): Wikidata for spans, heights and lengths, OpenStreetMap for the
line of the deck and for every tower that somebody has mapped. Where no tower is mapped, the middle of the main span is the spot that Wikidata gives, which lies
within a tenth of a span of it nine times in ten. A bridge with no line on the map is left out: better none than one in the wrong place."""

from __future__ import annotations

import csv
import json
import math
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from photocopy.bridges import FAMOUS, STAND  # noqa: E402

OWN = {"Millau Viaduct": (343, 270), "Akashi Kaikyō Bridge": (298, 90), "Sydney Harbour Bridge": (134, 55), "Forth Bridge": (110, 48), "Willie L. Brown Jr. Bridge": (160, 67)}  # top and deck over the water, where the databases mean something else by "height"
LEAST = 300.0  # metres of main span: below that a bridge is no mark on a horizon
WIKIDATA = """SELECT ?b ?bLabel ?name ?cc ?len ?span ?h ?w ?clear ?lat ?lon ?kindLabel WHERE {
 ?b wdt:P31/wdt:P279* wd:Q12280 ; p:P625/psv:P625 ?c . ?c wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lon .
 ?b p:P2787/psn:P2787/wikibase:quantityAmount ?span . FILTER(?span > 200)
 OPTIONAL { ?b p:P2043/psn:P2043/wikibase:quantityAmount ?len } OPTIONAL { ?b p:P2048/psn:P2048/wikibase:quantityAmount ?h }
 OPTIONAL { ?b p:P2049/psn:P2049/wikibase:quantityAmount ?w } OPTIONAL { ?b p:P2793/psn:P2793/wikibase:quantityAmount ?clear }
 OPTIONAL { ?b wdt:P1705 ?name } OPTIONAL { ?b wdt:P17/wdt:P297 ?cc } OPTIONAL { ?b wdt:P31 ?kind }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul" } }"""
SERVER = "https://overpass-api.de/api/interpreter"
ROUND = 350  # metres about the spot Wikidata gives, where its deck must pass


def question(spots) -> str:
    """What the map has about each (lat, lon, span): ways over a bridge there, and every pylon as far as its main span reaches."""
    q = []
    for a, b, span in spots:
        r = int(1.3 * span + 500)
        q.append(f'way(around:{ROUND},{a},{b})["bridge"]["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)$"];way(around:{ROUND},{a},{b})["bridge"]["railway"~"rail|subway"];'
                 f'nwr(around:{r},{a},{b})["bridge:support"~"pylon|tower"];nwr(around:{r},{a},{b})["man_made"="tower"]["tower:type"~"suspension|bridge|pylon"];way(around:{ROUND},{a},{b})["man_made"="bridge"];')
    return "[out:json][timeout:40][maxsize:100000000];(" + "".join(q) + ");out tags geom;"


def ask(d: Path) -> None:
    get = lambda f, *a: subprocess.run(["curl", "-sf", "--max-time", "175", "-A", "photocopy-horizon", "-o", str(d / f), *a]).returncode == 0
    if not (d / "wikidata.csv").exists():
        get("wikidata.csv", "-G", "-H", "Accept: text/csv", "--data-urlencode", f"query={WIKIDATA}", "https://query.wikidata.org/sparql")
    spots = [(*q["at"], max(q["span"])) for _, q in sorted(known(d).items()) if max(q["span"]) >= LEAST]
    for i in range(0, len(spots), 10):  # ten at a time: the server is shared, and turns large questions away when it is busy
        for _ in range(20):
            if (d / f"map-{i:04d}.json").exists() or get(f"map-{i:04d}.json", "--data-urlencode", "data=" + question(spots[i:i + 10]), SERVER):
                break
            time.sleep(15)


def known(d: Path) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for r in csv.DictReader(open(d / "wikidata.csv")):
        q = out.setdefault(r["b"].split("/")[-1], dict(name=r["bLabel"], names=set(), kinds=set(), cc=set(), at=(float(r["lat"]), float(r["lon"])), len=set(), span=set(), h=set(), w=set(), clear=set()))
        q["names"] |= {r["bLabel"], r["name"]} - {""}
        q["kinds"].add(r["kindLabel"])
        q["cc"].add(r["cc"])
        for k in ("len", "span", "h", "w", "clear"):
            if r[k]:
                q[k].add(float(r[k]))
    return out


def on_map(d: Path) -> tuple[list, list]:
    """Decks (tags, points) and pylons (lat, lon, height or 0, whether somebody drew its outline)."""
    ways, pylons, had = [], [], set()
    for f in sorted(d.glob("map-*.json")):
        for e in json.loads(f.read_text())["elements"]:
            if (e["type"], e["id"]) in had:
                continue
            had.add((e["type"], e["id"]))
            t = e.get("tags", {})
            if "bridge:support" in t or t.get("man_made") == "tower":
                b = e.get("bounds")
                m = re.match(r"[\d.]+", t.get("height", ""))
                pylons.append((*((e["lat"], e["lon"]) if e["type"] == "node" else ((b["minlat"] + b["maxlat"]) / 2, (b["minlon"] + b["maxlon"]) / 2)), float(m[0]) if m else 0.0))
            elif e.get("geometry"):
                ways.append((t, np.array([(g["lat"], g["lon"]) for g in e["geometry"]])))
    return ways, pylons


class Here:
    """Metres about a spot."""
    def __init__(self, at):
        self.at, self.k = at, 111320 * math.cos(math.radians(at[0]))

    def xy(self, p):
        p = np.atleast_2d(p)
        return np.stack([(p[:, 1] - self.at[1]) * self.k, (p[:, 0] - self.at[0]) * 110950], 1)

    def back(self, q):
        return [round(float(self.at[0] + q[1] / 110950), 5), round(float(self.at[1] + q[0] / self.k), 5)]


def kind(q: dict) -> str | None:
    s = " ".join(q["kinds"])
    return "hung" if "suspension" in s else "stayed" if "stayed" in s else "arch" if "arch bridge" in s and "deck arch" not in s else "cantilever" if "cantilever bridge" in s and "concrete" not in s else None


def main(d: Path) -> None:
    lines, pylons = on_map(d)
    T = np.array(pylons).reshape(-1, 3)
    rows, why, miss = [], {}, []
    for qid, q in sorted(known(d).items()):
        k, span = kind(q), max(q["span"])
        if k is None or span < LEAST or re.match(r"former|old |proposed", q["name"], re.I):
            continue
        here = Here(q["at"])
        famous = next((f for rx, cc, f in FAMOUS if cc in q["cc"] and f.get("main") and any(re.search(rx, n.lower()) for n in q["names"])), {})
        # the way it runs: the largest road over it, near the spot that Wikidata gives
        best, tops = None, []
        for t, g in lines:
            if t.get("man_made") == "bridge":
                continue
            m = here.xy(g)
            m = np.stack([np.interp(np.linspace(0, len(m) - 1, 60), range(len(m)), m[:, i]) for i in (0, 1)], 1) if len(m) < 60 else m
            if (off := np.hypot(*m.T).min()) > ROUND * 1.2:
                continue
            m = m[np.hypot(*m.T) < 1.1 * span + 300]
            long = float(np.hypot(*(m.max(0) - m.min(0)))) if len(m) > 1 else 0
            named = qid in (t.get("wikidata"), t.get("bridge:wikidata")) or bool(q["names"] & {t.get(n) for n in ("name", "bridge:name", "name:en")}) or bool(t.get("bridge:structure"))
            if long > .25 * span and (best is None or (named, long) > best[0]):
                best = (named, long), m
        if f := STAND.get(famous.get("stand")):
            at = here.xy(np.array(f))
        else:
            if best is None:
                why[q["name"]] = "no line on the map"
                continue
            c = best[1].mean(0)
            way = np.linalg.svd(best[1] - c, full_matrices=False)[2][0]
            # pylons that stand together are one tower, or its two legs; two towers a span apart, near the spot and along the way, are its own
            tw = here.xy(T[:, :2]) if len(T) else np.zeros((0, 2))
            on = np.flatnonzero(np.hypot(*tw.T) < 1.6 * span + 400)
            groups: list[list[int]] = []
            for i in on:
                g = next((g for g in groups if np.hypot(*(tw[g].mean(0) - tw[i])) < 55), None)
                g.append(i) if g else groups.append([i])
            C = np.array([(tw[g].min(0) + tw[g].max(0)) / 2 for g in groups]).reshape(-1, 2)
            pairs = [(abs(np.hypot(*(C[j] - C[i])) - span) + .5 * abs((C[i] + C[j]) / 2 @ way), i, j) for i in range(len(C)) for j in range(i + 1, len(C))
                     if abs(np.hypot(*(C[j] - C[i])) - span) < .06 * span and abs((C[j] - C[i]) @ way) > .9 * span]
            if pairs:
                _, i, j = min(pairs)
                d_ = (C[j] - C[i]) / np.hypot(*(C[j] - C[i]))
                s_, off = (C - C[i]) @ d_, np.abs((C - C[i]) @ [-d_[1], d_[0]])
                keep = [m for m in np.argsort(s_) if off[m] < 25 and (m in (i, j) or k == "stayed" or any(abs(abs(s_[m] - s_[n]) - span) < .06 * span for n in range(len(C)) if off[n] < 25))]
                at, tops = C[keep], [float(T[groups[m], 2].max()) for m in keep]
                if len(keep) == 2:
                    miss.append(float(np.hypot(*(at.mean(0)))) / span)
            elif best[0][1] > .6 * span:  # the spot that is given lies within a tenth of a span of the middle, nine times in ten
                m = float(-c @ way)
                at, tops = np.array([c + way * (m + e * span / 2) for e in (-1, 1)]), []
            else:
                why[q["name"]] = f"no two pylons {span:.0f} m apart, {len(C)} on the map"
                continue
        way = (at[-1] - at[0]) / np.linalg.norm(at[-1] - at[0])
        S = (at - at[0]) @ way
        side = famous.get("side") or {"hung": .30, "stayed": .42, "arch": .06, "cantilever": .36}[k] * span
        if (whole := max(q["len"], default=0)) and span * 1.02 < whole < 2.4 * (S[-1] - S[0]) and not famous.get("side"):
            side = max((whole - (S[-1] - S[0])) / 2, .05 * span)
        ends = [-side - .1 * span, S[-1] + side + .1 * span]
        clear = max(q["clear"], default=0)
        deck = famous.get("deck") or (clear + 6 if 10 < clear < 260 else 0)
        # how high it stands over the water: as published, if that can be so. Some give the road's height, or the tower's over the road
        over = {"hung": span / 9.6, "stayed": span / 4.6, "arch": span / 5.2, "cantilever": span / 6}[k]
        usual = over + (0 if k == "arch" else deck or float(np.interp(span, (300, 600, 1000, 2000), (30, 48, 62, 72))))
        given = [h for h in [*([max(tops)] if tops else []), *sorted(q["h"])] if (span / 11 + 15 < h < span / 9 + 130 if k == "hung" else .8 * usual < h < 1.7 * usual)]
        tall = famous["tower"] + deck if famous.get("tower") and deck else given[0] if given else usual
        deck = deck or float(np.clip(tall - span / 10.5, 18, 100) if k == "hung" else np.interp(span, (300, 600, 1000, 2000), (30, 48, 62, 72)))
        if k == "arch" and deck > tall:  # the road runs over it
            tall = deck - 3
        tall, deck = OWN.get(q["name"], (tall, deck))
        wide = next((w for w in sorted(q["w"]) if 9 < w < 62), 26.0)
        rows.append([re.sub(r"^Category:|^Q\d+$", "", q["name"]) or next((n for n in q["names"] if not re.match(r"Q\d+$", n)), "a bridge"), k, [here.back(p) for p in at], [here.back(at[0] + way * e) for e in ends], round(tall), round(deck), round(2 * famous["half"] if famous.get("half") else wide), famous.get("paint", "")])
        why[q["name"]] = "ok"
    rows.sort(key=lambda r: -r[4])
    rows = [r for i, r in enumerate(rows) if r[0] == "a bridge" or all(r[0] != q[0] or abs(r[2][0][0] - q[2][0][0]) > .05 for q in rows[:i])]  # (an old one that a greater of its name has replaced)
    rows.sort(key=lambda r: r[2][0])
    out = Path(__file__).resolve().parents[2] / "photocopy/farspans.json"
    out.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")
    print(len(rows), "bridges,", out.stat().st_size, "bytes; left out:", sum(v != "ok" for v in why.values()))
    print("the middle of the main span lies off the spot that Wikidata gives by, in spans:", [round(float(np.quantile(miss, v)), 2) for v in (.25, .5, .75, .9)], len(miss))
    if "-v" in sys.argv:
        print(*(f"{k}: {v}" for k, v in why.items() if v != "ok"), sep="\n")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    if "--ask" in sys.argv:
        folder.mkdir(parents=True, exist_ok=True)
        ask(folder)
    main(folder)
