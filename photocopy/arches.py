"""Triumphal arches: a block of stone with one way through it, or three, under an entablature and an attic.

A map has the outline and with luck the height. The rest follows the order they have kept since Rome: how wide the way is, where the
arch springs, columns on pedestals between three ways, carved panels on the piers beside a single one."""

from __future__ import annotations

import math
import re

import numpy as np
import shapely

from . import ornament as o

NAME = re.compile(r"\barc de triomphe|triumphal arch|\barc(?:o|ul|h) (?:di|de|del|della|dei|d'|of) |\barc de (?:tibère|germanicus|berà|triomf)|triumph(?:bogen|tor|pforte)|\bsieges?tor\b|\bwashington (?:square )?arch\b|\bwellington arch\b"
                  r"|^marble arch$|\bmemorial arch(?:way)?\b|soldiers.{0,24}\barch\b|\bvictory arch\b|\bpuerta de (?:alcal|toledo)|\bporte (?:saint|st)[- ](?:denis|martin)|\bgateway of india|^india gate$|\bpatuxai|\btriumfalna|триумфальн"
                  r"|თაღი|αψίδα (?:του|τοῦ)|\bhadrian'?s (?:arch|gate)|\btak\b.{0,8}-i|개선문|凯旋门|凱旋門", re.I)
NEVER = re.compile(r"\b(hotel|street|shop|store|station|metro|apartments?|café|cafe|restaurant|bar|bridge|cinema|office|school|centre|center)\b", re.I)
WORDS = {  # what is cut into the attic of those everybody reads
    "washington square arch": ["LET VS RAISE A STANDARD TO WHICH", "THE WISE AND THE HONEST CAN REPAIR", "THE EVENT IS IN THE HAND OF GOD"],
    "washington arch": ["LET VS RAISE A STANDARD TO WHICH", "THE WISE AND THE HONEST CAN REPAIR", "THE EVENT IS IN THE HAND OF GOD"],
    "arch of constantine": ["IMP CAES FL CONSTANTINO MAXIMO", "P F AVGVSTO S P Q R"], "arco di costantino": ["IMP CAES FL CONSTANTINO MAXIMO", "P F AVGVSTO S P Q R"],
    "arch of titus": ["SENATVS", "POPVLVSQVE ROMANVS", "DIVO TITO DIVI VESPASIANI F"], "arco di tito": ["SENATVS", "POPVLVSQVE ROMANVS", "DIVO TITO DIVI VESPASIANI F"],
}


def names(p: dict) -> list[str]:
    n = p.get("names") or {}
    return [str(v) for v in (p.get("name"), n.get("primary"), *dict(n.get("common") or []).values()) if v]


def known(p: dict, area: float, height: float) -> bool:
    all_ = names(p)
    return 25 < area < 1600 and (not height or height < 75) and any(NAME.search(v) for v in all_) and not any(NEVER.search(v) for v in all_[:2]) and p.get("subtype") not in ("residential", "commercial", "education", "medical")


def _pierced(M, a, d, L, y0, y1, holes, kind) -> None:
    """A wall from a along d with round-headed ways through it: (middle, width, crown) from left to right."""
    n = o.out(d)

    def put(q):
        M.face([(a[0] + d[0] * x, y, a[1] + d[1] * x) for x, y in q], (n[0], 0.0, n[1]), kind, [(x, (y - y0) / (y1 - y0)) for x, y in q])
    at = 0.0
    for u, w, crown in holes:
        if u - w / 2 - at > .01:
            put([(at, y0), (u - w / 2, y0), (u - w / 2, y1), (at, y1)])
        q = [(u - math.cos(t) * w / 2, crown - w / 2 + math.sin(t) * w / 2) for t in np.linspace(0, math.pi, 25)]
        for (x0, h0), (x1, h1) in zip(q, q[1:]):
            put([(x0, h0), (x1, h1), (x1, y1), (x0, y1)])
        at = u + w / 2
    if L - at > .01:
        put([(at, y0), (L, y0), (L, y1), (at, y1)])


def _way(M, a, d, u, w, y0, crown, deep, stone, holes=(), ribs=True) -> None:
    """The inside of one: its two walls, and the vault with its coffers. `deep` into the wall at a."""
    n = np.array(o.out(d))
    spring, r = crown - w / 2, w / 2
    l, q = np.array(o.at(a, d, u - r)), np.array(o.at(a, d, u + r))
    _pierced(M, l, -n, deep, y0, spring, holes, stone) if holes else M.upright(l, l - n * deep, y0, spring, spring, stone)
    _pierced(M, q - n * deep, n, deep, y0, spring, [(deep - x, k, c) for x, k, c in reversed(holes)], stone) if holes else M.upright(q - n * deep, q, y0, spring, spring, stone)
    T = np.linspace(0, math.pi, 25)
    c = np.array(o.at(a, d, u))

    def P(t, into, rr):
        s = c + np.array(d) * math.cos(t) * rr - n * into
        return float(s[0]), float(spring + math.sin(t) * rr), float(s[1])

    def put(pts, m):
        if float(np.cross(np.subtract(pts[1], pts[0]), np.subtract(pts[2], pts[0])) @ np.asarray(m)) < 0:
            pts = pts[::-1]
        M.face(pts, tuple(float(v) for v in m), o.TRIM)
    down = lambda t: (-d[0] * math.cos(t), -math.sin(t), -d[1] * math.cos(t))
    for t0, t1 in zip(T, T[1:]):
        put([P(t0, 0, r), P(t0, deep, r), P(t1, deep, r), P(t1, 0, r)], down((t0 + t1) / 2))
    if not ribs or w < 3:
        return
    b, k = min(.09 * w, .8), max(2, round(deep / (w * .24)))
    thick = b * .3
    for x in np.linspace(b / 2, deep - b / 2, k + 1):  # ribs across, and bars along between them: what is left is coffers
        for t0, t1 in zip(T, T[1:]):
            m = down((t0 + t1) / 2)
            put([P(t0, x - b / 2, r - thick), P(t0, x + b / 2, r - thick), P(t1, x + b / 2, r - thick), P(t1, x - b / 2, r - thick)], m)
            for s in (-1, 1):
                put([P(t0, x + s * b / 2, r), P(t0, x + s * b / 2, r - thick), P(t1, x + s * b / 2, r - thick), P(t1, x + s * b / 2, r)], (-n[0] * s, 0, -n[1] * s))
    for t in np.linspace(0, math.pi, 10)[1:-1]:
        h = b / r / 2
        put([P(t - h, 0, r - thick * .98), P(t - h, deep, r - thick * .98), P(t + h, deep, r - thick * .98), P(t + h, 0, r - thick * .98)], down(t))
        for s in (-1, 1):
            put([P(t + s * h, 0, r), P(t + s * h, deep, r), P(t + s * h, deep, r - thick), P(t + s * h, 0, r - thick)], (-d[0] * math.sin(t) * s, math.cos(t) * s, -d[1] * math.sin(t) * s))


def raise_arch(j, M, look, rng):
    from .buildings import BLANK, IRON, LEVEL, TRIM
    from .classical import of_wall, relief
    q = np.asarray(shapely.minimum_rotated_rectangle(j.poly).exterior.coords)[:4, :2]
    a, b = q[1] - q[0], q[2] - q[1]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    W, D, c = float(np.hypot(*a)), float(np.hypot(*b)), q.mean(0)
    d = a / W
    n = np.array(o.out(d))
    H = float(j.tags.get("height") or j.height or 0)
    H = H if H > .5 * W else float(np.clip(W * (1.12 if W > 30 else 1.2), 6, 60))
    g, y0 = j.ground, j.base - .4
    order = H * .085
    top = g + H * .70  # of the wall under the entablature
    crown = g + H * .62
    three = W / H > 1.07 and W > 11
    main = min(W * (.27 if three else .42), 1.5 * (crown - g) / 2)
    ways = [(W / 2, main, crown)]
    if three:
        side = W * .155
        ways = [(W * .165, side, g + H * .37), ways[0], (W * .835, side, g + H * .37)]
    spring = crown - main / 2
    across = D > .42 * W and D > 9 and not three
    cut = [(D / 2, D * .38, min(g + H * .40, spring - H * .02))] if across else []
    with of_wall(M):
        for s in (1, -1):
            m = d * s
            p = c + n * s * D / 2 - m * W / 2  # its left corner, seen from in front of it
            _pierced(M, p, m, W, y0, top, ways if s > 0 else [(W - u, w, k) for u, w, k in ways[::-1]], BLANK)
            e = c + m * W / 2 + n * s * D / 2
            _pierced(M, e, -n * s, D, y0, top, cut, BLANK)
        p = c + n * D / 2 - d * W / 2
        for u, w, k in ways:
            _way(M, p, d, u, w, y0, k, D, BLANK, cut if u == W / 2 else ())
        for u, w, k in cut:  # from the flank into the great way, on both sides
            for s in (1, -1):
                e = c + d * s * W / 2 + n * s * D / 2
                _way(M, e, -n * s, u, w, y0, k, (W - main) / 2, BLANK)
        foot, sill = H * .075, H * .016
        ends = lambda m, L, holes: [(x0, x1) for x0, x1 in zip([0.0] + [u + w / 2 for u, w, _ in holes], [u - w / 2 for u, w, _ in holes] + [L]) if x1 - x0 > .2]
        for s in (1, -1):
            m = d * s
            p = c + n * s * D / 2 - m * W / 2
            H_ = ways if s > 0 else [(W - u, w, k) for u, w, k in ways[::-1]]
            piers = ends(m, W, H_)
            for x0, x1 in piers:
                M.ledge(o.at(p, m, x0), o.at(p, m, x1), y0, g + foot * .8, H * .012)
                M.ledge(o.at(p, m, x0), o.at(p, m, x1), g + foot * .8, g + foot, H * .018)
                M.ledge(o.at(p, m, x0), o.at(p, m, x1), spring - sill, spring, H * .010) if not three else None
            for u, w, k in H_:
                o.opening(M, p, m, u, w, k - w * .5 - .01, k, 2, None, frame=w * .085, proud=H * .009, sill=False)
                y = k - w * .02
                M.box(o.at(p, m, u, H * .008), m, (w * .055, H * .012), y, min(y + w * .2, top), TRIM, under=True)  # the keystone
            e = c + m * W / 2 + n * s * D / 2
            for x0, x1 in ends(-n * s, D, cut):
                M.ledge(o.at(e, -n * s, x0), o.at(e, -n * s, x1), y0, g + foot, H * .015)
                M.ledge(o.at(e, -n * s, x0), o.at(e, -n * s, x1), spring - sill, spring, H * .010)
            if across:
                u, w, k = cut[0]
                o.opening(M, e, -n * s, u, w, k - w * .5 - .01, k, 2, None, frame=w * .085, proud=H * .009, sill=False)
                relief(M, e, -n * s, D / 2, D * .55, spring + H * .05, top - H * .03)
            if three:
                for x in (W * .022, W * .317, W * .683, W * .978):  # a column on a pedestal beside each way
                    f = np.array(o.at(p, m, min(max(x, W * .035), W * .965), W * .032))
                    M.box(f, m, (W * .032, W * .036), y0, g + H * .17, TRIM)
                    M.box(f, m, (W * .036, W * .040), g + H * .155, g + H * .17, TRIM)
                    o.column(M, tuple(f), g + H * .17, top, W * .021, "corinthian", tuple(m))
                    M.box(f, m, (W * .029, W * .036), top, top + order, TRIM)
                    M.box(f, m, (W * .036, W * .044), top + order * .8, top + order, TRIM, under=True)
                    o.statue(M, tuple(f), top + order, H * .15, math.atan2(n[0] * s, n[1] * s), int(rng.integers(0, 9)))
                for x in (W * .165, W * .835):  # two scenes in the round over each low way
                    for z in (-.032, .032):
                        disc = np.array(o.at(p, m, x + W * z, .02))
                        T, R = np.linspace(0, o.TAU, 19)[:-1], W * .027
                        for R, out in ((W * .029, .10), (W * .024, .16)):
                            M.face([(float(disc[0] + m[0] * math.cos(t) * R + n[0] * s * out), float(g + H * .52 + math.sin(t) * R), float(disc[1] + m[1] * math.cos(t) * R + n[1] * s * out)) for t in T], (float(n[0] * s), 0.0, float(n[1] * s)), TRIM)
                    relief(M, p, m, x, W * .13, g + H * .415, g + H * .465)
            else:
                for x0, x1 in piers:
                    w = (x1 - x0) * .66
                    if w > 1.2:
                        relief(M, p, m, (x0 + x1) / 2, w, spring + H * .035, min(spring + H * .035 + w * .62, top - H * .02))
                        if H > 14:  # and a group before each pier, on a block of its own
                            f = o.at(p, m, (x0 + x1) / 2, w * .24)
                            up = g + H * .12
                            M.box(f, m, (w * .42, w * .26), y0, up, TRIM)
                            M.box(f, m, (w * .45, w * .29), up - H * .012, up, TRIM, under=True)
                            tall = min(spring - up - H * .05, H * (.24 if across else .19))
                            for k, (dx, part) in enumerate(((0, 1.0), (-.26, .78), (.26, .74)) if across else ((0, 1.0),)):
                                o.statue(M, o.at(p, m, (x0 + x1) / 2 + dx * w, w * (.20 if k else .26)), up, tall * part, math.atan2(n[0] * s, n[1] * s), int(rng.integers(0, 9)))
        # entablature, attic and its cap
        E = o.square(tuple(c), tuple(d), W / 2, D / 2)
        o.entablature(M, E, top, order, .02, True, dentils=True, back=W * .02, own=True)
        y1, inset = g + H, W * .012
        A = o.square(tuple(c), tuple(d), W / 2 - inset, D / 2 - inset)
        o.slab(M, A, top + order * .9, y1 - H * .03, BLANK, LEVEL)
        o.moulding(M, A, [(H * .012, top + order), (H * .012, top + order + H * .018), (0, top + order + H * .026)], True)
        o.cornice(M, A, y1 - H * .02, H * .035, H * .022, True)
        o.slab(M, o.square(tuple(c), tuple(d), W / 2 - inset * 1.4, D / 2 - inset * 1.4), y1 - H * .03, y1, TRIM, LEVEL)
    rows = next((WORDS[v.lower()] for v in names(j.tags) if v.lower() in WORDS), None)
    low, high = top + order + H * .04, y1 - H * .065
    for s in (1, -1):
        m = d * s
        p = c + n * s * (D / 2 - inset) - m * W / 2
        wide = W * (.43 if three else .80)
        o.opening(M, p, m, W / 2, wide, low, high, 0, None, frame=H * .008, proud=H * .006, sill=False)
        if rows and (s > 0 or three or len(rows) < 3):
            step = (high - low) / (len(rows) + .5)
            for k, t in enumerate(rows):
                o.inscribe(M, p, m, W / 2, high - step * (k + 1), step * .62, t, wide * .92, o=.03)
        elif not three:
            many = 2 * round(wide / (high - low) * .8) + 1  # shields in a row, a battle to each
            T, mid = np.linspace(0, o.TAU, 17)[:-1], (low + high) / 2
            for k in range(many):
                at = o.at(p, m, W / 2 + wide * ((k + .5) / many - .5))
                for R, out in (((high - low) * .33, H * .004), ((high - low) * .25, H * .008)):
                    ring = [(float(at[0] + m[0] * math.cos(t) * R + n[0] * s * out), float(mid + math.sin(t) * R), float(at[1] + m[1] * math.cos(t) * R + n[1] * s * out)) for t in T]
                    M.face(ring, (float(n[0] * s), 0.0, float(n[1] * s)), TRIM)
                    for u, v in zip(ring, ring[1:] + ring[:1]):
                        e = np.array([u[0] + v[0] - 2 * at[0], u[1] + v[1] - 2 * mid, u[2] + v[2] - 2 * at[1]])
                        e -= np.array([n[0], 0, n[1]]) * (e @ np.array([n[0], 0, n[1]]))
                        back = np.array([n[0], 0, n[1]]) * s * H * .004
                        M.face([u, tuple(map(float, u - back)), tuple(map(float, v - back)), v], tuple(map(float, e / np.linalg.norm(e))), TRIM)
        if three:
            for x in (W * .15, W * .85):
                with of_wall(M):
                    relief(M, p, m, x, W * .15, low, high)
    return y1, False, True
