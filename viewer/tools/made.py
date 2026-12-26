#!/usr/bin/env python3
"""Bake what people built by hand for the shared world (the things of earth/, photocopy/things.py) the great television towers (photocopy/teletowers.json)
and the great bridges (photocopy/farspans.json) for rough drafts, which have no Python to build them with:

  SITE/tall/made/index.json      where each stands, how high it is and from how far off it is seen
  SITE/tall/made/NAME.gz         all of its corners, triangles and members, each thing about its own spot; NAME-2.gz, NAME-6.gz as it is seen from far off,
                                 without what is smaller than so many metres
  python viewer/tools/made.py SITE [NAME ...]      # a few minutes with 4 jobs

viewer/src/draft/made.ts reads them. A file is a line of JSON with a line break, blanks up to a multiple of four, and then the arrays one after another in the order of `ORDER`."""
import gzip
import json
import math
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from photocopy import farspans as F, kit as K, things as T  # noqa: E402

ORDER = (("arc", "<f4", 1), ("water", "<f4", 1), ("index", "<u4", 1), ("members", "<f4", 12), ("groups", "<f4", 9), ("spans", "<f4", 8),
         ("position", "<u2", 3), ("normal", "i1", 3), ("stuff", "u1", 1), ("colour", "u1", 3), ("size", "u1", 1))
TALL, HORIZON, LOW = 60.0, 30_000.0, 12.0  # as in earth.py and teletowers.py
FLAT = 2.5  # metres: what stands no higher than this and takes nobody's place is paving, a bed or a wall that the draft lays in its own way
NOT = {"petra-treasury", "meteora", "rousanou", "grand-canyon"}  # they stand in rock that was shaped for them


def grown(p: dict) -> bool:
    return p["is"] in ("jet", "flowers", "people", "cars", "bulbs")


def stood(M: K.Kit, hull) -> bool:
    """Whether one walks about under it, as between the Eiffel Tower's feet: walls that close a ring make a house, four piers don't."""
    low = [shapely.LineString([(m[0], m[2]), (m[4], m[6])]) for m in M.members if min(m[1], m[5]) < 3 and math.dist((m[0], m[2]), (m[4], m[6])) > .01]
    if M.T:
        P = np.asarray(M.P, float)[np.asarray(M.T)]
        low += [shapely.MultiPoint(q[:, [0, 2]]).convex_hull for q in P[(P[..., 1].min(1) < 3) & (P[..., 1].max(1) > .5)]]
    if not low:
        return False
    on = shapely.union_all(shapely.buffer(low, 1.0, quad_segs=1))
    return sum(shapely.Polygon(q.exterior).area for q in getattr(on, "geoms", [on])) > .4 * hull.area


def made(t: dict, least: float) -> tuple[dict, dict] | None:
    parts = T.check(t["parts"])
    if any(p["is"] == "ground" for p in parts) and not t.get("instead"):
        return None
    M = T.moved(T.make([p for p in parts if not grown(p)]), float(t.get("turn", 0)), (0, 0, 0))
    b = T.reach(M)
    if not b or b[4] < FLAT and not t.get("instead"):
        return None
    lat, lon = (float(v) for v in t["at"].split(","))
    say = dict(name=t["thing"], at=[lat, lon], top=round(b[4], 1), reach=round(max(-b[0], b[3], -b[2], b[5]), 1))
    if t.get("instead"):
        foot = T._foot(M)
        if t.get("_low"):
            foot = np.array([(q[0], q[2]) for q in [*M.P, *(e for m in M.members for e in (m[:3], m[4:7]))] if q[1] < LOW], float).reshape(-1, 2)
        if len(foot):
            hull = shapely.MultiPoint(foot).convex_hull.buffer(.5).simplify(.3)
            if hull.area > 400 and not stood(M, hull):
                say["open"] = True
            say["hull"] = [round(v, 1) for p in shapely.get_coordinates(hull)[:-1] for v in p]
    if not least:
        say["way"] = [round(v, 1) for q in T.in_the_way(M, lambda x, z: np.zeros(np.shape(x))) for v in q]
    if least:
        K.lighter(M, least)
    return say, K.pack(M) or {}


def bridge(row) -> tuple[dict, dict]:
    """A great bridge as it is seen from the hills round about (farspans.py), its heights counted from the water; which that is, a draft knows by the ground along it."""
    name, kind, towers, ends, top, deck, wide, paint = row
    lat, lon = (sum(p[i] for p in towers) / len(towers) for i in (0, 1))
    P = np.array([((q - lon) * 111320 * math.cos(math.radians(lat)), (lat - p) * 111180) for p, q in towers + ends])
    at = F.Line(P[0], P[len(towers) - 1])
    S = [float((p - at.a) @ at.d) for p in P[:len(towers)]]
    lo, hi = sorted(float((p - at.a) @ at.d) for p in P[len(towers):])
    colour = F.PAINT.get(name) or paint or (F.PALE if kind == "stayed" else F.GREY)
    M = K.Kit({F.BLANK: (K.CONCRETE, F.STONE if kind != "stayed" else F.PALE, 0), F.ACCENT: (K.METAL, colour, 0), F.TRIM: (K.METAL, colour if kind != "stayed" else F.PALE, 0)})
    F.draw(M, name, kind, S, (lo, hi), at, top, deck, wide, lambda s: 0.0, lambda s: -8.0)
    line = [q for s in np.linspace(S[0], S[-1], 13) for q in (at.a + at.d * s).tolist()]
    whole_ = [q for s in (lo, hi) for q in (at.a + at.d * s).tolist()]
    return dict(name=name, at=[lat, lon], top=top, reach=round(max(map(abs, whole_)) + 20, 1), over=[round(q, 1) for q in line], road=[*(round(q, 1) for q in whole_), deck, wide]), K.pack(M)


def whole(name: str, touches: list[dict], least: float) -> tuple[dict, bytes] | None:
    say, out = [], {k: [] for k, *_ in ORDER}
    for t in touches:
        if "thing" not in t:
            continue
        got = made(t, least)
        if not got:
            continue
        q, m = got
        if "position" in m:
            P = m["position"]
            low, wide = P.min(0), np.maximum(P.max(0) - P.min(0), 1e-3)
            q |= dict(corners=len(P), triangles=len(m["index"]), spans=len(m["spans"]), low=[round(float(v), 3) for v in low], wide=[round(float(v), 3) for v in wide])
            m["position"] = np.round((P - np.array(q["low"])) / np.array(q["wide"]) * 65535).clip(0, 65535)
            m["index"] = np.asarray(m["index"]).ravel()
            m["index"] = np.r_[m["index"][:1], np.diff(m["index"].astype(np.int64))] % 2 ** 32  # each from the one before it, which packs to a third
            if m.get("fronts"):
                q["fronts"] = [[round(float(v), 4) for v in f] for f in m["fronts"]]
        if "members" in m:
            q |= dict(members=len(m["members"]), groups=len(m["groups"]))
        for k, *_ in ORDER:
            if k in m:
                out[k].append(np.asarray(m[k]))
        say.append(q)
    if not say:
        return None
    head = json.dumps(say, separators=(",", ":"), ensure_ascii=False).encode() + b"\n"
    body = [head + b" " * (-len(head) % 4)]
    for k, kind, each in ORDER:
        a = np.concatenate([np.asarray(v).reshape(-1, each) for v in out[k]]).astype(kind).tobytes() if out[k] else b""
        body.append(a + b"\0" * (-len(a) % 4))
    return say, gzip.compress(b"".join(body), 9, mtime=0)


def one(job: tuple[str, str]) -> dict | None:
    name, site = job
    if name.startswith("bridge/"):
        q, m = bridge(F.table()[int(name[7:])])
        q |= dict(members=len(m["members"]), groups=len(m["groups"]))
        head = json.dumps([q], separators=(",", ":"), ensure_ascii=False).encode() + b"\n"
        (Path(site) / "tall/made" / f"bridge-{name[7:]}.gz").write_bytes(gzip.compress(head + b" " * (-len(head) % 4) + m["members"].astype("<f4").tobytes() + m["groups"].astype("<f4").tobytes(), 9, mtime=0))
        return dict(id=f"bridge-{name[7:]}", at=q["at"], top=q["top"], far=min(80 * q["top"], F.REACH), corners=0, reach=round(q["reach"]), one=True)
    if name.startswith("tower/"):
        t = json.loads((ROOT / "photocopy/teletowers.json").read_text(encoding="utf-8"))[int(name[6:])]
        name, touches = "tower-" + "".join(c if c.isascii() and c.isalnum() else "-" for c in t["thing"].lower()).strip("-") + f"-{name[6:]}", [{**t, "instead": "part", "_low": LOW}]
    else:
        touches = json.loads((ROOT / "earth" / name / "place.json").read_text(encoding="utf-8"))["touches"]
        name = name.split("/")[-1]
    got = whole(name, touches, 0)
    if not got:
        return None
    say, full = got
    lat, lon = say[0]["at"]
    top = max(q["top"] for q in say)
    far = min(90 * top, HORIZON) if top >= TALL else 0
    k = math.cos(math.radians(lat))
    out = dict(id=name, at=[lat, lon], top=top, far=round(far), corners=sum(q.get("corners", 0) for q in say),
               reach=round(max(math.hypot((q["at"][0] - lat) * 111180, (q["at"][1] - lon) * 111320 * k) + q["reach"] for q in say)))
    folder = Path(site) / "tall/made"
    (folder / f"{name}.gz").write_bytes(full)
    if far:
        for least in (2, 6):
            (folder / f"{name}-{least}.gz").write_bytes(whole(name, touches, least)[1])
    return out


if __name__ == "__main__":
    site, only = sys.argv[1], set(sys.argv[2:])
    os.makedirs(Path(site) / "tall/made", exist_ok=True)
    jobs = [str(p.parent.relative_to(ROOT / "earth")) for p in sorted((ROOT / "earth").glob("*/*/place.json")) if p.parent.name not in NOT and '"thing"' in p.read_text(encoding="utf-8")]
    jobs += [f"tower/{i}" for i in range(len(json.loads((ROOT / "photocopy/teletowers.json").read_text(encoding="utf-8"))))]
    jobs += [f"bridge/{i}" for i in range(len(F.table()))]
    jobs = [j for j in jobs if not only or j.split("/")[-1] in only or j.split("/")[0] in only]
    with ProcessPoolExecutor(int(os.environ.get("JOBS", 4))) as pool:
        rows = [r for r in pool.map(one, [(j, site) for j in jobs]) if r]
    index = Path(site) / "tall/made/index.json"
    kept = [r for r in json.loads(index.read_text(encoding="utf-8")) if r["id"] not in {q["id"] for q in rows}] if only and index.exists() else []
    index.write_text(json.dumps(sorted(kept + rows, key=lambda r: r["id"]), separators=(",", ":")), encoding="utf-8")
    print(len(rows), "of", len(jobs), "places,", sum(p.stat().st_size for p in index.parent.iterdir()) // 1_000_000, "MB")
