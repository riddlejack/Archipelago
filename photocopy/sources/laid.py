"""What kind of stones a street is laid with, by OpenStreetMap. Overture folds hewn setts, cobbles and concrete pavers into one word, "paving_stones",
and stones as they were found into "unknown"; but it says which of OpenStreetMap's ways a piece of street was made from. A small copy of the numbers of
the ways that say which stones they have ships with the package (viewer/tools/laid.py bakes it), so nothing is asked of the network."""

from __future__ import annotations

import functools
import lzma
from pathlib import Path

import numpy as np

CREDIT = ("OpenStreetMap contributors (ODbL)", "https://www.openstreetmap.org/copyright")
SHIPPED = Path(__file__).with_name("laid.xz")
WORDS = ("sett", "cobblestone", "unhewn_cobblestone")  # the lists in the file, in this order (a "cobblestone" is with the last where round ones are what the country round it has)
FOLDED = {"paving_stones", "unknown"}


@functools.lru_cache(1)
def _all() -> tuple[np.ndarray, np.ndarray]:
    """The ways that say, sorted, and which of the words each says. Each list holds steps from one number to the next, seven bits to a byte, the low ones first."""
    raw = lzma.decompress(SHIPPED.read_bytes())
    sizes = np.frombuffer(raw, "<u4", len(WORDS))
    b = np.frombuffer(raw, np.uint8, offset=sizes.nbytes)
    first = np.flatnonzero(np.r_[True, b[:-1] < 128])
    nth = np.arange(len(b)) - np.repeat(first, np.diff(np.r_[first, len(b)]))
    steps = np.add.reduceat((b & 127).astype(np.int64) << (7 * nth), first)
    ids = np.concatenate([np.cumsum(q) for q in np.split(steps, np.cumsum(sizes)[:-1])])
    order = np.argsort(ids)
    return ids[order], np.repeat(np.arange(len(WORDS)), sizes)[order]


def word(way: int) -> str | None:
    """What OpenStreetMap calls the stones of one of its ways; None where it says something else, or nothing."""
    ids, which = _all()
    i = int(np.searchsorted(ids, way))
    return WORDS[which[i]] if i < len(ids) and ids[i] == way else None


def tell(props: dict) -> None:
    """Put the mapper's own word back into a street's `road_surface`, piece by piece where it was made of several ways. Where the word was
    "paving_stones" all along, that is `sure`."""
    ways = []
    for q in props.pop("sources", None) or []:
        way = (q.get("record_id") or "").partition("@")[0]
        if not q.get("property") and way[:1] == "w" and way[1:].isdigit():
            ways.append((*(q.get("between") or (0, 1)), int(way[1:])))
    if not ways or not any(r.get("value") in FOLDED for r in props.get("road_surface") or []):
        return
    out: list[dict] = []
    for r in props["road_surface"]:
        a, b = r.get("between") or (0, 1)
        a, b = a or 0, 1 if b is None else b
        cut = [(max(a, u), min(b, v), word(way)) for u, v, way in sorted(ways) if min(b, v) - max(a, u) > 1e-3] if r.get("value") in FOLDED else []
        if not cut or not any(q[2] for q in cut):
            out.append({**r, "sure": True} if cut and r["value"] == "paving_stones" else r)
            continue
        for u, v, said in cut:
            new = {**r, "value": said or r["value"], **({"sure": True} if not said and r["value"] == "paving_stones" else {})}
            if out and out[-1].get("between") and out[-1]["value"] == new["value"] and abs(out[-1]["between"][1] - u) < 1e-3:
                out[-1]["between"] = [out[-1]["between"][0], v]
            else:
                out.append({**new, "between": [u, v]})
    if len(out) == 1 and out[0].get("between") and out[0]["between"][0] < 1e-3 and out[0]["between"][1] > 1 - 1e-3:
        out[0]["between"] = None
    props["road_surface"] = out
