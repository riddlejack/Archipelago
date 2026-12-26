"""The sides and backs of houses built in rows. Only the street front was given the good brick, the cut stone or the paint; the walls nobody was meant to see
are of the cheapest brick there was, with plain windows. One shows wherever a lower house, or none, stands beside it.

A building has one record that says what it is made of (buildings.record). A house in a row gets a second one for those walls, after all the first ones."""
import numpy as np

from . import facades as fa

BACK, SIDE = 1, 2
ROWS = {"tenement", "painted tenement", "brussels house", "brussels brick", "west storefront", "hanse brick house", "brownstone", "rowhouse brick", "cast iron loft", "brick loft", "downtown brick", "terracotta block", "prewar apartments", "london stock", "red london brick", "terrace lace", "sf victorian", "sf edwardian"}
AMERICAN, BRITISH = ("#8f5f49", "#9a6b52", "#845546", "#a57a5c", "#93654f"), ("#94805c", "#8a7657", "#9c8a68", "#7f6d55")
WOODEN = {"sf victorian", "sf edwardian"}  # their sides are plain boards already


def clay(family: str, cc: str, seed: float) -> tuple | None:
    """The common brick (linear colour) at the side of a house, or None for one that is the same all round."""
    if family not in ROWS or family in WOODEN or cc not in ("US", "CA", "GB", "IE", "AU"):
        return None
    of = AMERICAN if cc in ("US", "CA") else BRITISH
    return tuple(float(v) for v in fa.linear(of[int(seed * 997) % len(of)]))


def of(m: dict, faces: list, cc: str) -> dict[int, tuple]:
    """Which buildings of a world have such walls: {building: colour}."""
    F, W = m["facts"], m.get("rows")
    if W is None or not len(W):
        return {}
    n = len(m["spans"])
    W = W[:m.get("shop_row") or None]
    code = W[:, 7].astype(int)
    hid = (W[:, 5] >= 1) & ((code % 4 == BACK) | (code % 4 == SIDE) & (W[:, 6] < 1))
    out = {}
    for b in np.unique(W[hid, 0].astype(int)):
        if b < n and F[b, 35] % 2 and F[b, 15] == fa.PUNCHED and (c := clay(faces[b], cc, float(F[b, 39]))):
            out[int(b)] = c
    return out


def split(m: dict, F: np.ndarray, T: np.ndarray, found: dict[int, tuple], laid: dict[int, np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """Gives the walls in question to records of their own, and returns the records and their materials with those added. `laid`: a building's brick."""
    found = {b: c for b, c in found.items() if b in laid}
    if not found:
        return F, T
    n, W, kind, row = len(F), m["rows"], m["kind"], m["row"].astype(int)
    twin = np.full(n, -1)
    twin[list(found)] = n + np.arange(len(found))
    G, S = F[list(found)].copy(), T[list(found)].copy()
    G[:, :3], G[:, 3] = list(found.values()), fa.BRICK
    G[:, 27], G[:, 29], G[:, 30], G[:, 52], G[:, 55] = 0, 0, 0, -1, 0  # no frames round the windows, no bands, no dressed foot, nothing of what was told of its front
    S[:, :6] = [laid[b] for b in found]
    walls = np.arange(len(W)) < (m.get("shop_row") or len(W))
    code, b = W[:, 7].astype(int), W[:, 0].astype(int)
    hid = walls & (W[:, 5] >= 1) & ((code % 4 == BACK) | (code % 4 == SIDE) & (W[:, 6] < 1))
    hid[hid] = twin[b[hid]] >= 0
    W[hid, 0] = twin[b[hid]]
    on = (kind == 0) & hid[row]
    m["building"], m["flanks"] = m["building"].copy(), np.append(m.get("flanks", ())[:n - len(m["spans"])], list(found)).astype(int)
    m["building"][on] = W[row[on], 0].astype(m["building"].dtype)
    return np.vstack([F, G]), np.vstack([T, S])


def whole(m: dict) -> None:
    """Undoes `split`, for a world that is packed a second time."""
    n = len(m["spans"])
    if len(m["facts"]) <= n:
        return
    back = np.concatenate([np.arange(n), m["flanks"]])
    m["building"] = back[m["building"].astype(int)].astype(np.uint32)
    walls = slice(0, m.get("shop_row") or None)
    m["rows"][walls, 0] = back[m["rows"][walls, 0].astype(int)]
    m["facts"] = m["facts"][:n]
