"""Where one deck runs into another, side on or at a bend, the two are one street there: neither's edge, railing or pavement crosses the other's road.

The map draws a viaduct in several pieces, and each piece is a bridge of its own to us (bridges.py), with a beam and a railing along either side
from end to end. `find` notes who meets whom, `clear` takes away what would lie across."""
from __future__ import annotations

from typing import NamedTuple

import numpy as np
import shapely

KINDS = {"beam", "arch", "ribs", "ribbon", "truss", "trestle", "timber"}  # what has plain edges: towers, trusses overhead and great cables stay
LEVEL = .7  # decks farther apart in height than this cross and don't meet
RIM = .8  # of the other deck, that keeps what stands there: its own edge is there


class Meet(NamedTuple):
    inner: object  # the other deck but for its rim
    road: object  # and its carriageway
    line: object  # its middle
    s: np.ndarray
    y: np.ndarray

    def height(self, xz) -> np.ndarray:
        return np.interp(shapely.line_locate_point(self.line, shapely.points(xz)), self.s, self.y)


def _strip(b, v0, v1):
    a, z = b.at(b.s, np.maximum(v0, -b.half)), b.at(b.s, np.minimum(v1, b.half))
    return shapely.make_valid(shapely.Polygon(np.r_[a, z[::-1]]))


def find(B) -> None:
    """Note on every bridge which decks it meets, and where along it its edges come onto them and leave them again."""
    plain = [b for b in B if b.kind in KINDS and not b.rail and not b.more.get("build")]
    decks = [_strip(b, -1e3, 1e3) for b in plain]
    for b in plain:
        b.more.pop("meets", None), b.more.pop("breaks", None)
    if len(plain) < 2:
        return
    tree = shapely.STRtree(decks)
    for i, b in enumerate(plain):
        for j in map(int, tree.query(decks[i], predicate="intersects")):
            o = plain[j]
            if j == i or o.road is None or (both := decks[i].intersection(decks[j])).area < 2:
                continue
            m = Meet(decks[j].buffer(-RIM), _strip(o, *o.road), shapely.LineString(o.c), o.s, o.y)
            at = np.array(both.representative_point().coords)
            own = np.interp(shapely.line_locate_point(shapely.LineString(b.c), shapely.points(at)), b.s, b.y)
            if m.inner.is_empty or abs(float(own[0] - m.height(at)[0])) > LEVEL:
                continue
            b.more.setdefault("meets", []).append(m)
            s = np.arange(0, b.length, .1)
            for e in (1, -1):
                p = b.at(s, e * (b.wide(s) - .15))
                for area in (m.inner, m.road):
                    b.more.setdefault("breaks", []).extend(s[1:][np.diff(shapely.contains_xy(area, *p.T).astype(int)) != 0].tolist())


def clear(M, b, kinds=None) -> int:
    """Take out of a bridge's mesh what lies across the decks it meets: everything that stands up from them, or, told `kinds`, only faces of
    those on their carriageways. Returns how much went."""
    gone = 0
    for m in b.more.get("meets", ()):
        if M.T:
            P, T = np.asarray(M.P, float), np.asarray(M.T, int)
            c, top = P[T].mean(1)[:, [0, 2]], P[T][:, :, 1].max(1)
            on = shapely.contains_xy(m.inner if kinds is None else m.road, *c.T)
            if kinds is not None:
                on &= np.isin(np.asarray(M.K)[T[:, 0]], list(kinds))
            if on.any():
                over = np.full(len(T), 9.0)
                over[on] = top[on] - m.height(c[on])
                on &= (over > -.06) & (over < 2.4)
                M.T = [t for t, off in zip(M.T, on) if not off]
                gone += int(on.sum())
        if kinds is None and getattr(M, "members", None):
            c = np.array([[(q[k] + q[k + 4]) / 2 for k in range(3)] for q in M.members])
            on = shapely.contains_xy(m.inner, c[:, 0], c[:, 2])
            over = c[:, 1] - m.height(c[:, [0, 2]])
            on &= (over > -.06) & (over < 2.4)
            M.members = [q for q, off in zip(M.members, on) if not off]
            gone += int(on.sum())
    return gone
