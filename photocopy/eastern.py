"""The timber halls of East Asia: palaces, temples and shrines.

On the map the Forbidden City is nine hundred outlines without a height, a class or a material, and a builder that knew no better made its Hall of Supreme
Harmony a block of flats. Their names tell: every one ends in the word for its kind (殿 a throne hall, 門 a gate, 閣 a pavilion of two floors, 廟 a temple). Where
several such stand together, all that stands among them is of the same kind, with or without a name. What a hall has no height for follows from its depth,
as the old building manuals had it (Yingzao Fashi, 1103; Gongcheng Zuofa, 1734), and its colors from the country and the rank of the house."""

from __future__ import annotations

import math
import re
from dataclasses import replace

import numpy as np
import shapely

from . import facades as fa

LANDS = {"CN", "TW", "HK", "MO", "KR", "KP", "JP", "VN"}
END = r"(?=[\s)）・]|$)"
THRONE = re.compile(rf"(殿|宮|宫|金堂|本堂|講堂|讲堂|方丈|廟|庙|神社|太廟|太庙|전|궁|묘|대웅전){END}|^(điện|cung|miếu)\b|\b(miếu|điện|cung)$", re.I)  # there is no such place without one of these
HALL = re.compile(rf"(殿|宮|宫|堂|門|门|閣|阁|楼|樓|廟|庙|亭|軒|轩|齋|斋|庵|塔|坛|壇|庫裡|書院|方丈|배전|전|문|각|루|정|당|묘|방|재){END}|^(điện|cung|cửa|lầu|đình|tả|hữu|thái)\b|\b(môn|lâu|miếu|các|đường)$", re.I)
NEW = re.compile(r"hotel|酒店|饭店|飯店|ホテル|旅館|hostel|店|厅|銀行|银行|病院|医院|會館|会館|会馆|学校|學校|学園|center|centre|中心|大厦|大廈|ビル|商场|駐車|停车|\d+\s*(号|號)?\s*(楼|樓|栋)|\b(shop|cafe|restaurant|museum store|ticket)\b|公寓|아파트|빌딩|호텔|병원|학교", re.I)
WALL = re.compile(r"[墙牆塀]\d*$|담장$|\bwall\b", re.I)
FREE = {None, "temple", "shrine", "monastery", "palace", "pagoda", "public", "civic", "museum", "gatehouse", "roof", "pavilion", "monument"}
KEEP = re.compile(r"(城|天守閣?|castle)(?=[\s)）]|$)", re.I)
TURRET = re.compile(rf"(櫓|多聞|多門|隅櫓|門|殿|蔵|御殿){END}")
WALLED = re.compile(rf"(櫓|多聞|多門|隅櫓|廊下)(入口)?{END}|の門{END}")  # no shrine and no school has one of those
COPPER = re.compile(r"大阪城|osaka castle|名古屋城|nagoya castle", re.I)  # rebuilt under green copper
BLACK = re.compile(r"松本城|matsumoto|熊本城|kumamoto|岡山城|okayama|松江城|matsue", re.I)  # with black boards under the plaster
WARD = 170.0  # metres round a keep in which gates and turrets are its own
NEAR = 45.0  # metres from one hall to the next of the same house


def _coat(cc: str, emperor: bool, name: str) -> dict:
    """What a house of that rank wears: walls, posts and doors, the stone it stands on, tiles."""
    if cc in ("CN", "TW", "HK", "MO"):
        if emperor:  # yellow glaze was the emperor's
            return dict(walls=("#8f3d2e", "#8a3a2c", "#944233"), posts="#8a2f22", stone="#d5d0c4", roof=("#d09a32", "#c8922c", "#d4a03c"), painted=True)
        return dict(walls=("#94503c", "#b9ab90", "#a8553f"), posts="#7d3024", stone="#b5afa1", roof=("#5b5e5e", "#54585a", "#626562"))
    if cc in ("KR", "KP"):
        return dict(walls=("#c4ab82", "#bfa67e", "#c9b28c"), posts="#7c3a2a", stone="#bab4a6", roof=("#47494b", "#4e5051", "#434648"), painted=True)
    if cc == "VN":
        return dict(walls=("#d2ad62", "#cda75c", "#d7b671"), posts="#7f2e22", stone="#b7ae9b", roof=("#a35a34", "#c4902f", "#995330"))
    if re.search(r"神社|神宮|八幡|稲荷|天満", name):
        return dict(walls=("#e8e2d4", "#e4ddcd"), posts="#b1452c", stone="#a9a497", roof=("#5a4c3e", "#53483c", "#4c4f50"))
    return dict(walls=("#e6dfcf", "#ddd4c1", "#e9e3d6"), posts="#4b392b", stone="#a9a497", roof=("#4a4d4f", "#525557", "#45484b"))


def oblong(poly) -> bool:
    """One plain hall, and not a gallery that goes round a court."""
    return poly.area > .72 * shapely.minimum_rotated_rectangle(poly).area


def rise(poly, great: bool = False) -> float:
    """How high a hall stands over its floor, from its depth. The Hall of Supreme Harmony is 37 m deep and 27 high, a side hall 10 and 9."""
    from . import roofs
    _, _, W = roofs.principal(poly) if oblong(poly) else (0, 0, min(2.4 * poly.area / poly.length, 12))
    return round(float(np.clip((.5 * W + 8.4) if great else .56 * W + 3.4, 4, 38)), 1)


def outlines(near: dict, houses: list) -> list[tuple]:
    """Some buildings of the map as (tags, outline, near), with the pieces that somebody drew of them."""
    parts: dict[str, list] = {}
    for q in near.get("building_part", []):
        parts.setdefault(q.props.get("building_id"), []).extend((q.props, b) for b in getattr(q.geom, "geoms", [q.geom]) if b.geom_type == "Polygon")
    return [({**f.props, "name": f.name, "parts": parts.get(f.props.get("id"))}, f.geom, True) for f in houses]


def drawn(g, parts) -> dict:
    """What the map's own pieces say of a hall: how high the stone is that it stands on, where its roofs begin and end, and how many there are.
    All heights are counted from the ground. An outline with nothing but stone on it is a terrace."""
    tall, hard = lambda q: float(q.get("height") or 0), lambda q: q.get("facade_material") in ("stone", "marble", "concrete", "brick")
    stone = [(tall(q), b) for q, b in parts if hard(q) and not q.get("min_height") and q.get("roof_shape") in (None, "flat") and tall(q) > .4]
    roofs = [(tall(q), float(q.get("min_height") or 0), b) for q, b in parts if q.get("roof_shape") not in (None, "flat") and not hard(q) and b.area > .02 * g.area and tall(q) > 3]
    bodies = [(tall(q), b) for q, b in parts if q.get("facade_material") not in ("stone", "marble", "concrete") and not q.get("min_height") and b.area > .12 * g.area]
    if not roofs and not bodies:
        steps = sorted(((h, b) for h, b in stone if b.area > 60), key=lambda q: q[0])
        ramps = [(tall(q), b) for q, b in parts if hard(q) and q.get("roof_shape") == "skillion" and b.area > 4]  # (stairs, and the carved slab between two of them)
        return {"steps": steps, "ramps": ramps, "great": False, "height": max((h for h, _ in steps), default=1.0)}
    stand = max((h for h, b in stone if b.area > .3 * g.area), default=0.0)
    over = shapely.union_all([shapely.make_valid(b) for _, _, b in roofs if b.area > .05 * g.area] or [b for _, b in bodies]).buffer(.05)
    if over.is_empty or over.area < .72 * shapely.minimum_rotated_rectangle(over).area:
        over = max(getattr(over, "geoms", [over]), key=lambda b: b.area, default=over) if not over.is_empty else g
    else:
        over = shapely.minimum_rotated_rectangle(over)
    top = max(max((h for h, _, _ in roofs), default=0), max((h for h, _ in bodies), default=0))
    if top < stand + 2.5:
        top = stand + rise(g)
    eaves = sorted({round(h) for h, b in bodies if h > stand + 1.5})
    return {"stand": stand, "foot": max((b for h, b in stone if h == stand), key=lambda b: b.area, default=None), "over": over, "height": top - stand, "great": len(eaves) > 1,
            **({"eave": eaves[0] - stand} if eaves and eaves[0] - stand > 2 else {})}


HIPPED = re.compile("太和殿|乾清[宫宮]|坤[宁寧][宫宮]|奉先殿|皇[极極]殿|大成殿|祾恩殿|[献獻]殿|享殿")  # the rank that in China may wear four slopes and no gable


def halls(cc: str, raw) -> dict[int, dict]:
    """Which of the near outlines `raw` [(tags, outline, near, ...)] belong to such a house: what each wears, whether it is the great one, how high it is."""
    out: dict[int, dict] = {}
    if cc not in LANDS:
        return out
    near = [i for i, r in enumerate(raw) if r[2] and not r[0].get("part") and r[0].get("class") in FREE and not NEW.search(r[0].get("name") or "")]
    named = [i for i in near if HALL.search(raw[i][0].get("name") or "")]
    emperor = sum(bool(THRONE.search(raw[i][0].get("name") or "")) for i in named) >= 12
    for ward in shapely.get_parts(shapely.union_all([raw[i][1].buffer(NEAR / 2) for i in named])) if len(named) > 3 else ():
        own = [i for i in named if ward.intersects(raw[i][1])]
        throne = sum(bool(THRONE.search(raw[i][0].get("name") or "")) for i in own)
        if len(own) < 4 or not throne:
            continue
        yard = shapely.convex_hull(shapely.union_all([raw[i][1] for i in own])).intersection(ward.buffer(NEAR / 2)).buffer(12)
        house = [i for i in near if yard.contains(raw[i][1].centroid) and (raw[i][0].get("height") or 0) < 60 and (raw[i][0].get("num_floors") or 1) < 4]
        house = [i for i in house if not (WALL.search(raw[i][0].get("name") or "") and not oblong(raw[i][1]) and raw[i][1].area > 1500)]  # (not the wall round it all)
        sizes = sorted(raw[i][1].area for i in house if oblong(raw[i][1]))
        coat = _coat(cc, emperor, " ".join(raw[i][0].get("name") or "" for i in own))
        thrones = [i for i in house if i in own and oblong(raw[i][1]) and raw[i][1].area > 500 and THRONE.search(raw[i][0].get("name") or "")]
        chief = max(thrones, key=lambda i: raw[i][1].area) if len(thrones) > 1 else -1  # the one that the whole palace leads up to: two roofs, one over the other, also in Seoul where it is no larger than a barn
        for i in house:
            g = raw[i][1]
            great = oblong(g) and g.area > max(1200, 2.5 * sizes[len(sizes) // 2]) or i == chief
            if (sub := raw[i][0].get("parts")) and max((q.get("height") or 0) for q, _ in sub) > 2:
                out[i] = {**coat, "great": great, **(own_ := drawn(g, sub)), **({"great": True, "height": max(own_["height"], rise(g, True))} if i == chief and "over" in own_ else {})}
            else:
                out[i] = {**coat, "great": great, "height": raw[i][0].get("height") or rise(g, great)}
            if cc == "CN" and out[i]["great"] and (i == chief or HIPPED.search(raw[i][0].get("name") or "")):
                out[i]["hipped"] = True
            if i == chief:
                out[i]["chief"] = shapely.convex_hull(shapely.union_all([raw[k][1] for k in own]))
    for i in near:  # one that stands by itself in its cloister, as Nara's Great Buddha Hall does
        p, g = raw[i][0], raw[i][1]
        if i not in out and THRONE.search(p.get("name") or "") and (p.get("class") in ("temple", "shrine", "monastery") or p.get("subtype") == "religious") and g.area > 120 and oblong(g):
            great = g.area > 1200
            out[i] = {**_coat(cc, False, p["name"]), "great": great, **(drawn(g, p["parts"]) if p.get("parts") else {"height": p.get("height") or rise(g, great)})}
    return out


def court(w):
    """The ground between the halls of a palace, or None: paved for five hundred years with gray bricks, in China and round it."""
    cc = w.place.get("cc") or ""
    if cc not in ("CN", "TW", "KR", "VN"):
        return None
    if "eastern_court" not in w.data:
        raw = outlines(w.data["near"], w.data["near"].get("building", [])) if w.data.get("near") else []
        own = [raw[i][1] for i in halls(cc, raw)]
        w.data["eastern_court"] = shapely.union_all([shapely.convex_hull(q) for q in shapely.get_parts(shapely.union_all([g.buffer(40) for g in own]))]) if len(own) > 5 else None
    return w.data["eastern_court"]


def unlit(w) -> list[tuple[float, float, float]]:
    """Circles over a palace's courts: no street lamp stands before the throne hall."""
    c = court(w)
    if c is None:
        return []
    x, z = (v.ravel() for v in np.meshgrid(np.arange(c.bounds[0], c.bounds[2] + 30, 30.0), np.arange(c.bounds[1], c.bounds[3] + 30, 30.0)))
    on = shapely.contains_xy(c, x, z)
    return [(float(a), float(b), 22.0) for a, b in zip(x[on], z[on])]


def keeps(w, raw) -> dict[int, dict]:
    """A Japanese castle: its keep, and the turrets, gates and long houses on the walls round it."""
    if (w.place.get("cc") or "") != "JP":
        return {}
    from . import tenshu
    near, out = [i for i, r in enumerate(raw) if r[2] and not r[0].get("part") and not NEW.search(r[0].get("name") or "")], {}
    for i in near:
        p, g = raw[i][0], raw[i][1]
        name = p.get("name") or ""
        if not KEEP.search(name) or p.get("class") not in FREE | {"castle"} or p.get("subtype") not in (None, "civic", "entertainment") or not 90 < g.area < 3500:
            continue
        coat = dict(walls=("#f1efe9", "#edeae3"), posts="#2f2b28" if (boards := bool(BLACK.search(name))) else "#4b392b", stone="#a29a8a", roof=("#6d9a86", "#65917e") if COPPER.search(name) else ("#565b5e", "#5d6265") if boards else ("#7e8384", "#858a8a"))  # (a white castle has white plaster in the joints of its tiles too)
        for k in near:
            q, b = raw[k][0], raw[k][1]
            if k != i and k not in out and b.distance(g) < WARD and q.get("class") in FREE | {"castle"} and (TURRET.search(q.get("name") or "") or not q.get("name") and b.distance(g) < 80 and b.area < 1200):
                out[k] = {**coat, "great": False, "height": q.get("height") or rise(b)}
        found = [k for k in near if k in out]
        while found:  # the walls go on from turret to turret, round every ward: Himeji's west one lies two hundred metres from the keep
            g0 = raw[found.pop()][1]
            for k in near:
                q, b = raw[k][0], raw[k][1]
                if k != i and k not in out and b.distance(g) < 700 and (b.distance(g0) < 60 and (WALLED.search(q.get("name") or "") or q.get("class") == "castle") or b.distance(g0) < 5 and not q.get("name") and q.get("class") in FREE and b.area < 700):
                    out[k] = {**coat, "great": False, "height": q.get("height") or rise(b)}
                    found.append(k)
        out[i] = {**coat, "great": True, "keep": True, "boards": boards, "height": p.get("height") or tenshu.height(g)}
    return out


GREAT = "castle stone"  # the family of its walls: facing.BROAD lays them of far larger stones than any other


def wards(w):
    """Where every wall that holds up ground is a Japanese castle's: of huge fitted stones, like the foot of its keep."""
    if "castle_wards" not in w.data:
        raw = outlines(w.data["near"], w.data["near"].get("building", []))
        own = [raw[i][1].buffer(320 if q.get("keep") else 90) for i, q in keeps(w, raw).items()]
        if own:  # and its moats, however far out: both their banks are walls
            hill = shapely.union_all(own)
            own += [q.geom.buffer(30) for q in w.data["near"].get("water", []) if q.props.get("class") == "moat" and q.geom.geom_type in ("Polygon", "MultiPolygon") and q.geom.distance(hill) < 500]
        w.data["castle_wards"] = shapely.union_all(own) if own else None
    return w.data["castle_wards"]


def fitted(w, things: list) -> None:
    """Say so on each such wall."""
    if (about := wards(w)) is None:
        return
    for q in things:
        if q.what in ("terrace wall", "embankment") or q.what == "garden wall" and q.props.get("sort") in ("stone", "drystone", "concrete"):
            if about.intersects(q.poly):
                q.props["fitted"] = True


def mark(w, raw) -> int:
    """Put `eastern` on the outlines that belong to such a house, and a height where the map has none."""
    found = halls(w.place.get("cc") or "", raw) | keeps(w, raw)
    for i, hall in found.items():
        p, *rest = raw[i]
        raw[i] = ({**{k: v for k, v in p.items() if k != "parts"}, "eastern": hall, "height": hall["height"]}, *rest)
    if found:
        w.note("halls of palaces and temples", "mapped", "Overture buildings, by their names", f"{len(found)} outlines; where the map has no height it follows from their depth")
    return len(found)


def family(f: fa.Family, p: dict) -> fa.Family:
    q = p["eastern"]
    return replace(f, walls=q["walls"], trim=(q["stone"],), accent=(q["posts"],), roof=q["roof"], roofed=True, roof_skin=fa.TILE, skin=fa.BRICK if q.get("skin") == "brick" else fa.STUCCO, chimney=0.0, sash=(q["posts"],))
