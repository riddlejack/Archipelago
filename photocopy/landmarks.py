"""Buildings that are known by their shape: churches, palaces, lighthouses, towers, monuments, fountains.

`know` says what a thing on the map is, from its class, its name in any of a few dozen languages, the towers and places
mapped inside its outline, and its size. `look` gives it the habits of its region. Both run once a place, before
anything is raised; `build` then makes the mesh of one building. Nothing here knows any one building.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field, replace

import numpy as np
import shapely
import shapely.ops

from . import facades as fa
from .counts import counted
from . import arches, castles, rajput, communes, drywall, dzong, eastern, embank, fences, gates, gothic, loggia, mosques, paifang, quays, stairs, storied, surface, turbe
from . import masses as ms


@dataclass
class Look:
    """How a landmark of its kind is built where it stands."""
    what: str  # church, mosque, temple, palace, castle, colonnade, lighthouse, obelisk ...
    pitch: float = 1.0  # of the main roof, rise over run
    tall: float = 1.0  # of the nave, against its width
    arch: int = 2  # 0 flat, 2 round, 3 pointed
    high: float = 0.5  # windows, against the wall
    glass: float = 0.34  # windows, against the bay
    bay: float = 1.0
    tiers: bool = False  # two rows of windows on a high wall
    tower: str | None = "front"  # front, side, twin, beside, back, or "" for a bell on the gable
    side: bool = True
    cap: str = "needle"
    slim: float = 3.0  # height of the cap, against the tower's width
    stem: float = 1.2  # how far the shaft clears the ridge, against its width
    least: float = 90.0  # footprint too small for a tower
    cote: bool = True
    bells: int = 1  # arches side by side where the bells hang
    open: bool = False  # and nothing in them
    clock: bool = False
    spot: tuple = ()  # latitude, longitude and country, for those whose towers are known one by one (storied.py)
    dome: str = ""  # over the crossing: cone, onion, dome, low
    lantern: bool = True
    ribs: bool = False
    sheet: bool = False  # caps and domes in metal of the accent colour
    tiled: bool = False  # but its towers' caps in the tiles of its roof
    buttress: bool = False
    lace: bool = False  # its great tower ends in a spire of stone, pierced like lace
    pins: bool = False
    strips: bool = False  # flat piers between windows
    arcade: bool = False
    corbels: bool = False
    quoins: bool = False
    plinth: bool = True
    aisles: bool = False
    rose: bool = False
    hood: bool = False
    shaped: bool = False  # a curved gable
    order: bool = False  # pilasters and entablature
    portico: bool = False
    columns: str = "corinthian"
    crown: bool = False  # battlements on a flat tower
    white: bool = False  # tower in the trim's colour
    stone: bool = True  # bell housing
    cross: str = "latin"
    cock: bool = False
    old: bool = True  # turned to the east, not to the street
    hipped: bool = False
    storeys: int = 0
    statues: bool = False
    grand: bool = False  # so large that it is dressed as a palace
    laid: bool = False  # its family's walls are already what the map says of them
    dark: bool = False  # its clocks are black, their hands and hours gilt
    known: dict = field(default_factory=dict)  # what is on record of this one church (COUNTS)


# ------------------------------------------------------------------------------------------------ what a thing is

WORDS = {
    "lighthouse": r"lighthouse|leuchtturm|vuurtoren|\bphare\b|\bfar(o|ol)?\b (de|del|di|do|da)\b|\bfaro\b|\bfarol\b|\bfyr(et|tårn|torn)?\b|\w+fyr\b|majakka|latarnia morska|svjetionik|фар\b|маяк|φάρος|灯台|燈塔|灯塔|등대|deniz feneri|\bviti\b",
    "windmill": r"windmill|windm[üu]hle|\b\w*molen\b|moulin à vent|molin[oi] (de|a) vi?ento|väderkvarn|vindmølle|wiatrak|風車|ветряная мельница|ανεμόμυλος",
    "obelisk": r"obelis[ckq]|обелиск|オベリスク",
    "column": r"(trajan|triumph|victory|nelson|mari(en|an)|pest|plague|berlin).{0,12}(column|säule)|^colonna |^colonne (de|vend)|mariensäule|pestsäule|colonna (di|traiana)|columna (de|lui)|колонна",
    "colonnade": r"colonn?ad|colonnat|kolonn?ad|portico\b|\bstoa\b",
    "tomb": r"t[uü]rbe(si|ler[iı]?|leri)?\b|тюрбе|тырбе",
    "mosque": r"ayasofya|kariye cami|mosque|moschee|mosquée|mosquee|\bcami(i|si)?\b|masjid|mescid|mezquita|moschea|мечеть|джума|مسجد|جامع|מסגד|мәшіт|џамија|džamija|xhamia",
    "synagogue": r"synagog|sinagog|синагог|בית כנסת",
    "temple": r"\btemple\b(?! bar)|pagoda|\bwat [a-z]|\bmandir\b|\bstupa\b|\bshrine\b|dhamma|\bgompa\b|\bvihara|gurdwara|寺|神社|神宮|寶塔|宝塔|祠|廟|庙|사찰|사\)|\bchùa\b|\bpura\b|candi\b",
    "church": r"church|kirche|kirke\b|kyrka|kyrkja|kirkko|\bkerk\b|église|eglise|chiesa|\biglesia|\bigreja|esglé?[sz]i|cathedral|kathedrale|\bdom\b|domkirke|cattedrale|catedral|cathédrale|\bbasili[ckq]|chapel|kapelle|chapelle|"
              r"cappella|capilla|\bcapela|\bduomo\b|minster\b|münster\b|\babbey\b|abbazia|abadía|kości[oó]ł|\bkostel|katedr|templom\b|biserica|св\.|црква|церк[ов]|\bхрам|собор|часовня|ეკლესია|ტაძარი|եկեղեցի|教会|教堂|교회|성당|\bναός|εκκλησία|"
              r"santuario|parroquia|\bermita|\bparish\b|tabernacle|\bcrkva|cerkev|baznīca|bažnyčia|kirik\b|oratori[ou]",
    "castle": r"\bcastle\b|\w*burg ruin|\bfestung|castell[oa]?\b|\bcastillo\b|\bcastelo\b|\bcastell\b|\bfort(ress|e|aleza)?\b|\bkasbah|alc[aá]zar|citadel|\bzamek\b|\bhrad\b|кремл|крепост|ციხე|\bkale(si)?\b|قلعة|\bslott\b|\bborg\b(?! )",
    "palace": r"\bpalace\b|palazzo|\bpalais\b|\bpalast\b|palaci[ou]|palaz|schloss\b|château|chateau|palatium|дворец|სასახლე|\bmuse[uo]|museum|musée|music hall|parliament|parlament|\bcapitol(io|e)?\b|\bopera\b|opéra|\btheatre\b|\btheater\b|teatro|théâtre|"
              r"court ?house|city hall|town ?hall|rathaus|hôtel de ville|ayuntamiento|municipio|\bmunicipality|supreme court|\blibrary\b|biblioth|bibliot[eè]|mausoleum|conservator[iy]",
}
WORDS = {k: re.compile(v, re.I) for k, v in WORDS.items()}
NOT = re.compile(r"\b(hotel|hostel|apartments?|restaurant|café|cafe|bar|school|college|academy|parking|garage|shop|store|market|street|road|avenue|house of|housing|condo|residence|office|centre|center|station|pub|inn|deli|pizza|"
                 r"pfarramt|pfarrhaus|pfarrheim|rectory|parish (house|hall)|presbyter|kindergarten|nursery|daycare|museum shop|suites?|b&b|lodge)\b", re.I)
CLASSES = {
    "church": "church", "cathedral": "church", "chapel": "church", "basilica": "church", "monastery": "church", "wayside_shrine": "wayside", "mosque": "mosque", "synagogue": "synagogue", "temple": "temple", "shrine": "temple",
    "lighthouse": "lighthouse", "silo": "silo", "storage_tank": "tank", "digester": "tank", "slurry_tank": "tank", "gasometer": "tank", "water_tower": "water tower", "chimney": "chimney", "windmill": "windmill", "obelisk": "obelisk",
    "greenhouse": "greenhouse", "glasshouse": "greenhouse", "stadium": "stadium", "castle": "castle", "fort": "castle", "palace": "palace", "museum": "palace", "parliament": "palace", "courthouse": "palace", "townhall": "palace",
    "opera": "palace", "theatre": "palace", "library": "palace", "bell_tower": "bell tower", "minaret": "minaret", "ger": "yurt",
}
TOWERS = {"bell_tower": "bell tower", "lighthouse": "lighthouse", "minaret": "minaret", "water_tower": "water tower", "chimney": "chimney", "silo": "silo", "storage_tank": "tank", "gasometer": "tank", "cooling": "cooling tower", "cooling_tower": "cooling tower",
          "defensive": "castle tower", "watchtower": "castle tower", "observation": "observation", "windmill": "windmill", "obelisk": "obelisk"}
ASIA = set("CN TW HK MO JP KR KP VN TH LA KH MM MY SG ID BN PH IN NP BT LK BD PK MV MN".split())
NEW = set("US CA AU NZ BR MX AE QA SA SG HK KR JP CN".split())
# what a holy building with no more said of it most likely is, where it is not a church
HERE = {**dict.fromkeys("MV PK BD AF IR IQ SY JO SA AE QA KW BH OM YE EG LY TN DZ MA EH MR ML NE TD SD SO DJ KM SN GM GN TR AZ UZ TM TJ KG KZ ID MY BN XK".split(), "mosque"),
        **dict.fromkeys("IN NP BT LK TH LA KH MM VN CN TW HK MO JP KR KP MN".split(), "temple"), "IL": "synagogue"}
OTTOMAN = {"TR", "BA", "XK", "AL", "MK", "BG", "CY"}
TURM = re.compile(r"t(u|ü)rm|\btor\b|tor$|věž|baszta|\btower\b", re.I)
TILED_GATES = {"AT", "CH", "LI", "CZ", "DE", "HU", "SI", "SK", "PL", "LU"}
EAST = re.compile(r"buddh|hindu|shiva|krishna|vishnu|ganesh|mandir|pagoda|zen\b|wat |shinto|sikh|jain|guru|taoist|confuc|dharma|dhamma|lama|tibet|[\u3040-\u9fff\uac00-\ud7af]", re.I)
ZION = re.compile(r"israel|beth\b|shalom|sholom|emanu|sinai|zion|torah|jewish|hebrew|adath|shearith|b'?nai", re.I)
GRAND = re.compile(r"palace|palazzo|palais|palast|palacio|capitol|parliament|court ?house|city hall|town ?hall|rathaus|opera|дворец|სასახლე", re.I)
STANDS = re.compile(r"clock ?tower|bell ?tower|beffroi|belfort|campanile|carillon|glockenturm|uhrturm|rathausturm|rathaus|town ?hall|city hall|hôtel de ville|stadhuis|ayuntamiento|\bmunicip", re.I)
GATE = re.compile(r"(tor|poort)$|\b(town|city|west|east|north|south) ?gate$|^porte\b|^porta\b|^puerta\b|^brama\b|\bbrána$", re.I)  # of a town's wall
KEEP = re.compile(r"\b(tower|keep|donjon|gate ?house|bergfried|wohnturm|torre|tour|turm|hrad|castle)\b", re.I)
STRICT = {"lighthouse": "lighthouse", "castle": "castle", "mosque": "mosque", "synagogue": "synagogue"}


def _colonial(cc: str, lat: float, lon: float) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """The stone of Spanish America's churches where they were built of bare stone (else nothing: plastered), and what covers their domes. A
    colored dome is only for the few towns whose potters glazed tiles."""
    if cc in ("PE", "BO") and lon > -74.5 and lat < -11 or cc == "PE" and lat < -15.5:
        return (("#efece4", "#e6e2d8"), ("#e9e5da",)) if lat < -16 and lon < -71 else (("#a48b74", "#9a8170", "#ad9580"), ("#97826f", "#a08a76"))  # Arequipa's white tuff; Cusco's brown andesite, La Paz, Potosí
    if cc == "MX":
        if lat > 20.5:
            return ("#c79f86", "#c2a488", "#b99680"), (("#b5744c", "#c08a52") if lon > -101.6 else ("#c2a488",))  # pink quarry stone from Querétaro to Zacatecas
        glazed = 18.6 < lat < 19.4 and -98.7 < lon < -97.6  # Puebla
        return () if glazed or lat < 18 and lon > -94 else ("#a8988a", "#9d8c80", "#b3a08c"), ("#c79a4a", "#4f7f8f") if glazed else ("#a3604a", "#b08a72", "#a8988a")
    return (), {"EC": ("#e9e5da", "#8d979b", "#5f8f7a"), "CO": ("#e0d2b0", "#a8623f")}.get(cc, ("#efe9dc", "#e0d2b0", "#d6cfc4"))

def told(name: str | None) -> str | None:
    """What a name says a building is."""
    if not name:
        return None
    for k, r in WORDS.items():
        if r.search(name):
            return None if NOT.search(name) else k
    return None


def stately(p: dict, poly) -> bool:
    """Slender and square, and higher than houses: with a town hall by it that is its clock tower, not a stack of offices."""
    h, A = (p.get("height") or 0) - (p.get("min_height") or 0), poly.area
    if not (22 < h and 14 < A < 260 and h > 2.4 * math.sqrt(A) and (p.get("min_height") or 0) < 2):
        return False
    box = shapely.minimum_rotated_rectangle(poly).area
    q = np.asarray(shapely.minimum_rotated_rectangle(poly).exterior.coords)
    a, b = sorted((np.hypot(*(q[1] - q[0])), np.hypot(*(q[2] - q[1]))))
    return A > .72 * box and b < 1.7 * a


HALLS = re.compile(r"\w*hall(e|es|en|s)?\b|loggia|broletto|weigh ?house|\bwaag\b|rådhus|radnice|ratusz|raekoda|\bpalazzo (pubblico|vecchio|comunale)", re.I)


def clocked(p: dict, q: dict, g, cc: str = "") -> bool:
    """Whether the part q with the outline g is the clock tower of the building p: of a town hall, or of a market hall whose use nobody wrote down. Bruges' belfry was an office tower for want of the word."""
    if not stately(q, g) or q.get("borne") or GATE.search(p.get("name") or ""):  # (the round towers of a town gate have no clocks)
        return False
    old = cc not in NEW and p.get("class") in (None, "commercial", "retail", "museum") and p.get("subtype") in (None, "commercial", "entertainment") and "glass" not in (q.get("facade_material"), p.get("facade_material"))
    return civic(p) or old and (bool(HALLS.search(p.get("name") or "")) or q.get("facade_material") in ("stone", "brick", "sandstone", "limestone")) and (p.get("height") or 0) < .5 * (q.get("height") or 0)


def beneath(p: dict, bell: dict | None) -> dict:
    """What the hall of a building p is like whose clock tower is `bell`: built with it, a few tall floors of the same stone under a steep roof. Bruges' had fronts of glass."""
    if p.get("class") == "townhall" and spired(p):  # (Brussels' was a palace with columns, and its spire hung in the air above it)
        return dict(castle=True, cloth=True, range=True, roof_shape="hipped")
    if bell is None or civic(p):
        return {}
    return dict(castle=True, range=True, height=float(np.clip(p.get("height") or 0, 15.5, 19)), num_floors=None, roof_shape=p.get("roof_shape") if p.get("roof_shape") not in (None, "flat") else "hipped",
                **{k: bell[k] for k in ("facade_color", "facade_material") if bell.get(k) and not p.get(k)})


TOWN_HALL = re.compile(r"^(oud |het )?stadhuis\b|^(altes? |neues )?rathaus\b|^(ancien )?h[oô]tel de ville\b|\b(old )?town hall$|^(stará |staré )?radnice\b|^ratusz\b|^(stari )?(rotovž|magistrat)\b", re.I)


EAVES = ((50.8790, 4.7011, 21.0),)  # how high the walls of a Gothic town hall stand whose height no map has: Leuven's


def eaves(w, told) -> float:
    """The height of the walls of such a hall: two tall floors, or three where somebody measured them."""
    at = getattr(w, "frame", None)
    known = next((h for a, o, h in EAVES if at is not None and abs(at.lat - a) < .01 and abs(at.lon - o) < .015), None)
    return known or float(np.clip(told or 0, 16.0, 21.0))


def signed_halls(w) -> int:
    """The map knows Delft's town hall as "civic", with no name, and has its name on a pin inside it: whoever asked for the market place was never shown it. The outline takes the name.
    Brussels' has not even a pin; but a civic house of an old town under a slender belfry is its town hall."""
    near, n, cc = w.data.get("near") or {}, 0, (getattr(w, "place", None) or {}).get("cc") or ""
    pins = [f for f in near.get("place", []) if f.geom.geom_type == "Point" and f.props.get("basic_category") in (None, "government_office", "city_hall", "town_hall") and TOWN_HALL.search(f.name or "")]
    high = {}
    for q in near.get("building_part", []) if cc and cc not in NEW else []:
        if (q.props.get("height") or 0) > 45 and q.geom.area < 260 and q.props.get("roof_shape") in ("pyramidal", "cone", "dome", "onion", "hipped") and "glass" not in (q.props.get("facade_material"), q.props.get("roof_material")):
            high[q.props.get("building_id")] = True
    old = [f.geom for f in near.get("building", []) if f.props.get("class") in ("church", "cathedral") and f.geom.area > 250] if cc in ("BE", "NL") else []
    for f in near.get("building", []):
        if f.name and not f.props.get("class") and f.props.get("subtype") in (None, "civic") and TOWN_HALL.search(f.name) and 150 < f.geom.area < 6000 and any(f.geom.distance(c) < 90 for c in old):
            f.props |= {"class": "townhall", "subtype": "civic", "by_name": True}  # (Leuven's, the most carved of them all, was nothing but "civic": one was shown the church across the street)
            if cc == "BE" and f.geom.area < 2600:
                f.props["height"] = eaves(w, f.props.get("height"))
            n += 1
        if f.name or f.props.get("class") not in ("civic", "townhall", "government") or not 250 < f.geom.area < 9000:
            continue
        pin = next((q for q in pins if f.geom.contains(q.geom)), None)
        if pin is None and f.props.get("id") not in high:
            continue
        f.props |= {"names": pin.props["names"] if pin else {"primary": "Town hall"}, "class": "townhall", "subtype": "civic"}
        n += 1
    return n


def spired(p: dict) -> bool:
    """A slender tower with a pointed roof that rises far above houses, drawn among the parts of the building p."""
    return bool(p.get("belfried")) or any((q.get("height") or 0) > 45 and g.area < 260 and q.get("roof_shape") in ("pyramidal", "cone") for q, g in p.get("parts") or [])


def _spire_of(parts: list) -> list:
    """Of the parts of such a hall, those of a Gothic tower that somebody drew in storeys: a shaft from the ground, what stands on it, and the turrets round that."""
    top = max(((q, g) for q, g in parts if g.area > 12 and q.get("roof_shape") in ("pyramidal", "cone")), key=lambda t: t[0].get("height") or 0, default=None)
    if top is None or not (top[0].get("min_height") or 0) > 20 or top[0]["height"] < 60:
        return []
    shaft = next((t for t in parts if (t[0].get("min_height") or 0) < 1 and abs((t[0].get("height") or 0) - top[0]["min_height"]) < 2 and top[1].representative_point().within(t[1]) and t[1].area < 260), None)
    if shaft is None:
        return []
    return [shaft] + [t for t in parts if t is not shaft and (t[0].get("min_height") or 0) > 20 and t[1].within(shaft[1].buffer(3)) and t[0].get("height")]


def _of_hall(q: dict, g, parts: list) -> dict:
    """What a part of such a hall is: high ones its towers, the great one the hall itself, and a shaft that carries another part has no roof of its own."""
    if not (q.get("roof_shape") or q.get("min_height")) and g.area > 200 and (q.get("height") or 0) < 45:
        return dict(castle=True, cloth=True, range=True, roof_shape="hipped")
    borne = any(k is not g and abs((o.get("min_height") or 0) - (q.get("height") or 0)) < 1.5 and k.representative_point().within(g.buffer(1)) for o, k in parts)
    return (dict(castle=True) if (q.get("height") or 0) > 20 else {}) | (dict(borne=True, roof_shape="flat") if borne and q.get("height") else {})


def _with_turrets(parts: list) -> tuple | None:
    """Of the parts of a town hall's block, the hall itself, if somebody drew it with the turrets at its corners (Leuven): its outline, and each turret as x, z and radius."""
    small = [g for q, g in parts if g.area < 25 and q.get("roof_shape") in ("pyramidal", "cone")]
    if len(small) < 2:
        return None
    best = max(((g, [t for t in small if t.distance(g) < .4]) for q, g in parts if 120 < g.area < 1500), key=lambda k: (len(k[1]), k[0].area), default=(None, []))
    if len(best[1]) < 2:
        return None
    g = shapely.geometry.polygon.orient(best[0].buffer(1.2, join_style="mitre").buffer(-1.2, join_style="mitre").simplify(.35), 1.0)
    # (the outline without the bays cut out for the turrets, which stand before its corners)
    whole = shapely.union_all([g, *[t.buffer(.1) for t in best[1]]]).buffer(-1.7, join_style="mitre").buffer(1.7, join_style="mitre")
    whole = max(getattr(whole, "geoms", [whole]), key=lambda h: h.area)
    return whole, [(float(t.centroid.x), float(t.centroid.y), math.sqrt(t.area / math.pi)) for t in best[1]]


def town_halls(w, raw) -> int:
    """A town hall that only its name gives away is one all the same: Bruges' was a brick house of seven floors. In the Low Countries one that stands by the old church is
    older than any brick house round it: a few tall floors of pale stone under a steep roof."""
    cc, n = w.place.get("cc") or "", 0
    holy = [g for p, g, near, *_ in raw if near and p.get("class") in ("church", "cathedral", "chapel") and g.area > 250]
    for i, (p, g, near, *rest) in enumerate(raw):
        if near and cc not in NEW and p.get("class") == "townhall" and spired(p):
            stone = {k: p.get(k) or v for k, v in (("facade_material", "stone"), ("facade_color", "#a59f95" if cc == "BE" else "#c2b9a5" if cc in ("NL", "FR") else None)) if p.get(k) or v}
            parts = p["parts"]
            if tower := _spire_of(parts):  # the masons' great work, storey over storey of lights: built as a minster's tower is, and not of the hall's plain walls
                parts = [t for t in parts if not any(t[1] is h for _, h in tower)]
                foot = max(tower, key=lambda t: t[1].area)[1]
                raw.append(({"id": f"{p.get('id')}/tower", "class": "bell_tower", "subtype": None, "flaming": True, "height": max(q["height"] for q, _ in tower), **stone,
                             "parts": [({**{k: v for k, v in q.items() if v is not None}, **stone}, h) for q, h in tower]}, foot.simplify(.3), near, *rest))
            bare = beneath(p, None) if tower and not any(q.get("height") for q, _ in parts) else {}  # nothing else is drawn in height: the outline is the hall
            raw[i] = ({**p, **stone, **bare, "belfried": True, "parts": [({**_of_hall(q, h, p["parts"]), **stone, **{k: v for k, v in q.items() if v is not None}}, h) for q, h in parts]}, g, near, *rest)
            n += 1
        if not near or cc in NEW or p.get("cloth") or p.get("class") and not p.get("by_name") or p.get("subtype") not in (None, "civic", "entertainment", "service") or not 150 < g.area < 6000 or not TOWN_HALL.search(p.get("name") or ""):
            continue
        q = {**p, "class": "townhall", "subtype": "civic"}
        if cc in ("BE", "NL") and g.area < 2600 and p.get("facade_material") in (None, "stone", "sandstone", "limestone") and any(g.distance(c) < 90 for c in holy):
            q |= beneath({k: v for k, v in p.items() if k not in ("subtype", "class")}, {}) | dict(facade_color=p.get("facade_color") or ("#b1a899" if cc == "BE" else "#c3b698"), facade_material=p.get("facade_material") or "stone")
            if cc == "BE":  # clothhall.py
                q |= {"cloth": True, "height": eaves(w, p.get("height"))}
                q["eaves"] = q["height"]
                if (own := _with_turrets(p.get("parts") or [])) is not None:  # the old hall is one house of the block that the town has its offices in now
                    old, turrets = own
                    raw.append(({**{k: v for k, v in q.items() if k not in ("parts", "has_parts")}, "id": f"{p.get('id')}/hall", "turrets": turrets}, old, near, *rest))
                    left = max(getattr(r := g.difference(old.buffer(.05, join_style="mitre")), "geoms", [r]), key=lambda h: h.area)
                    raw[i] = ({**{k: v for k, v in p.items() if k not in ("parts", "has_parts", "by_name", "height")}, "class": None, "name": None, "names": None}, left, near, *rest)
                    n += 1
                    continue
        raw[i] = (q, g, near, *rest)
        n += 1
    return n


def in_the_stream(w, raw) -> int:
    """A small "palace" with a river round it was built to be held, and not to be looked at: old stone walls with few windows under a steep roof (Annecy's Palais de l'Isle had a temple front)."""
    wet, n = (w.data.get("wet") or {}).get(0), 0
    if wet is None or (w.place.get("cc") or "") in NEW:
        return 0
    lap = np.asarray(wet, np.float32)
    for i, (p, g, near, *rest) in enumerate(raw):
        if not near or not 200 < g.area < 1200 or p.get("class") not in (None, "palace", "museum", "castle") or told(p.get("name")) != "palace":
            continue
        rim = g.buffer(2).exterior
        q = shapely.line_interpolate_point(rim, np.arange(0, rim.length, 1.0))
        if (w.grids[0].sample(lap, shapely.get_x(q), shapely.get_y(q)) > .5).mean() > .4:
            raw[i] = ({**p, "class": None, "subtype": None, "island": True, "castle": True, "range": True, "height": float(np.clip(p.get("height") or 0, 11, 17)), "num_floors": None,
                       "facade_color": p.get("facade_color") or "#a09783", "facade_material": p.get("facade_material") or "stone"}, g, near, *rest)
            n += 1
    return n


def civic(p: dict) -> bool:
    return p.get("subtype") in ("civic", "education") or p.get("class") in ("government", "townhall", "public", "civic", "courthouse", "university")


def _over_a_gate(p: dict, area: float, cc: str) -> bool:
    """A slender old tower of a town's wall in the countries where such towers have steep tiled roofs: it has a name and nobody has written down what it is."""
    h = p.get("height") or p.get("seen_height") or 0
    wide = 170 if TURM.search(p.get("name") or "") else 90
    return bool(p.get("name")) and p.get("class") is None and p.get("subtype") in (None, "civic") and 14 <= area < wide and h > 12 and h > 2.2 * math.sqrt(area) and not p.get("num_floors") and cc in TILED_GATES


def _afar(w, raw) -> dict[int, dict]:
    """The great churches and mosques beyond the near houses: a skyline is known by them. Those the map draws in parts are taken apart instead (skyline.py)."""
    out, cc = {}, w.place.get("cc") or ""
    for i, (p, poly, near, *_) in enumerate(raw):
        if not near and not p.get("part") and not p.get("parts") and _over_a_gate(p, poly.area, cc):
            out[i] = dict(what="castle tower")  # (Lucerne's nine on the hill over the town had been shafts with nothing on them)
            continue
        if near or p.get("part") or p.get("parts") or poly.area < 420 or p.get("subtype") != "religious" and p.get("class") not in ("church", "cathedral", "basilica", "mosque"):
            continue
        own, k = told(p.get("name")), CLASSES.get(p.get("class"))
        k = own if own in ("church", "mosque") else k or (HERE.get(cc, "church") if p.get("class") in (None, "religious") and cc not in NEW else None)
        if k in ("church", "mosque") and not (cc in NEW and (p.get("height") or p.get("seen_height") or 0) < 16):  # a new country's are often sheds
            out[i] = dict(what=k, qibla=mosques.qibla(w.frame.lat, w.frame.lon))
    return out


OLD_WORLD = set("AD AL AM AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GE GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM TR UA VA XK".split())
STREETS = ("primary", "secondary", "tertiary", "residential", "unclassified", "living_street", "pedestrian", "trunk")


def faces(w, poly) -> tuple[float, float] | None:
    """The way a church of the New World turns its front, (east, south): to the square it stands on, or else to the nearer street, with one end or the other. In the old one most look west, and this
    speaks only of a church that lies north and south with one end right on a square and the other far from it (Sant'Ignazio in Rome)."""
    from .roofs import principal
    ang, long, _ = principal(poly)
    old = w.place.get("cc") in OLD_WORLD
    if old and abs(math.cos(ang)) > .72:
        return None
    ends = [shapely.Point(poly.centroid.x + s * math.cos(ang) * long / 2, poly.centroid.y + s * math.sin(ang) * long / 2) for s in (-1, 1)]
    near = w.data["near"]
    squares = [f.geom for k in ("land_use", "land") for f in near.get(k, []) if f.props.get("class") in (("plaza", "pedestrian", "square") if old else ("plaza", "park", "pedestrian", "garden", "square")) and (300 if old else 800) < f.geom.area < 4e4]
    streets = [f.geom for f in near.get("segment", []) if f.props.get("subtype") == "road" and f.props.get("class") in STREETS]
    for kind, most in ((squares, 9 if old else 50), *([] if old else [(streets, 60)])):
        if kind:
            a, b = (float(shapely.distance(kind, e).min()) for e in ends)
            if min(a, b) < most and abs(a - b) > (20 if old else 5):
                s = 1 if b < a else -1
                return s * math.cos(ang), s * math.sin(ang)
    return None


def know(w, raw) -> dict[int, dict]:
    """For each of the near outlines `raw` [(tags, outline, near, corners)] that is a landmark: what it is and what is mapped in it."""
    near = [i for i, r in enumerate(raw) if r[2]]
    out: dict[int, dict] = _afar(w, raw)
    if not near:
        return out
    tree = shapely.STRtree([raw[i][1] for i in near])
    hints: dict[int, list] = {}
    for f in w.data["near"].get("infrastructure", []):
        k = TOWERS.get(f.props.get("class"))
        if not k:
            continue
        for q in tree.query(f.geom, predicate="intersects"):
            g = raw[near[q]][1]
            if f.geom.geom_type == "Point" or g.intersection(f.geom).area > 0.4 * min(g.area, f.geom.area):
                hints.setdefault(near[q], []).append((k, f))
    seen: dict[int, str] = {}
    mahals = rajput.halls(w)
    names: dict[int, list] = {}
    for f in w.data["near"].get("place", []):
        c, n = f.props.get("basic_category") or "", f.name or ""
        if (f.props.get("confidence") or 0) < 0.5 or f.geom.geom_type != "Point":
            continue
        k = STRICT.get(c) or ("church" if ("church" in c or "cathedral" in c or c == "religious_organization") and told(n) == "church" else None)
        if k is None:
            continue
        q = tree.query_nearest(f.geom, max_distance=6 if k == "lighthouse" else 0.5, all_matches=False)
        if len(q):
            names.setdefault(near[int(q[0])], []).append(k)
    cc = w.place.get("cc") or ""
    halls = [i for i in near if raw[i][0].get("class") in ("townhall", "courthouse", "parliament") or STANDS.search(raw[i][0].get("name") or "")]
    halls = (halls, shapely.STRtree([raw[i][1] for i in halls])) if halls else None
    for i in near:
        p, poly = raw[i][0], raw[i][1]
        if p.get("eastern"):  # (eastern.py)
            out[i] = dict(what="temple")
            continue
        if communes.one(p, poly.area, cc, w.frame.lat, w.frame.lon):
            out[i] = dict(what="commune", at=(w.frame.lat, w.frame.lon))
            continue
        if loggia.one(p, poly.area, cc):
            out[i] = dict(what="loggia", at=(w.frame.lat, w.frame.lon))
            continue
        if p.get("flaming"):
            out[i] = dict(what="bell tower")
            continue
        if not p.get("part") and p.get("class") not in ("church", "cathedral", "chapel") and storied.one(p, poly, cc):
            out[i] = dict(what="storied tower")
            continue
        if stately(p, poly) and (p.get("class") in ("townhall", "clock_tower") or STANDS.search(p.get("name") or "") or halls and len(halls[1].query(poly, predicate="dwithin", distance=1.5))):
            out[i] = dict(what="civic tower")
            continue
        if p.get("part"):
            continue
        c, s, A = p.get("class"), p.get("subtype"), poly.area
        own = told(p.get("name")) if not p.get("island") else None
        k = CLASSES.get(c)
        h = p.get("height") or 0
        if NOT.search(p.get("name") or "") and c not in ("church", "cathedral", "chapel", "mosque"):
            own = None
            if s == "religious":
                continue
        if k in ("church", "mosque", "temple", "synagogue") or s == "religious":
            k = own if own in ("mosque", "temple", "synagogue", "tomb") else k or (own if own in ("church",) else HERE.get(cc, "church") if A > 130 and c is None or c == "religious" and A > 300 else None)
        elif own and k is None:
            free = c is None and s in (None, "civic", "religious", "entertainment", "education", "service")
            if own in ("lighthouse", "obelisk", "column"):
                k = own if c in (None, "service", "monument", "tower", "public", "civic") and (own == "lighthouse" and A < 900 or A < 130) else None
            elif own == "windmill":
                k = own if 12 < A < 260 and c in (None, "service", "industrial", "agricultural", "house", "museum", "farm") else None
            elif own in ("church", "mosque", "temple", "synagogue"):
                k = own if free and A > 60 else None
            elif own == "tomb":
                k = own if 25 < A < 900 and (free or c in ("mausoleum", "tomb", "monument", "historic")) else None
            elif own == "palace":
                k = own if A > 260 and (free or c in ("civic", "public", "government", "university", "office", "museum", "theatre", "train_station")) else None
            elif own == "castle":
                k = own if free and A > 60 else None
            else:
                k = own
        if k == "church" and own in ("obelisk", "column", "lighthouse"):
            k = own
        for t, f in hints.get(i, []):
            if t in ("bell tower", "castle tower", "minaret", "observation") and A > max(170, 2.2 * f.geom.area) and f.geom.geom_type != "Point":
                continue  # a tower inside something larger
            if k in (None, "church", "castle") and (A < 260 or t == "lighthouse" or t == "castle tower" and A < 700 and k is None):  # (a bastion is broad)
                k = t
        got = names.get(i, [])
        if k is None and got and c in (None, "service", "public", "house"):
            t = max(set(got), key=got.count)
            if t == "lighthouse" and A < 900 or t != "lighthouse" and A > 130 and s is None and not p.get("num_floors"):
                k = t
        if k is None and s in ("civic", "education", "entertainment") and A > 900 and c in ("civic", "public", "government", "university", "train_station", "library", "museum", "college") and (p.get("facade_material") in ("stone", "marble", "limestone", "sandstone") or h == 0 and False):
            k = "palace"
        if k is None and c is None and s is None and A > 900 and h >= 12 and cc not in NEW and p.get("facade_material") in ("stone", "marble", "limestone", "sandstone") and p.get("roof_shape") in (None, "flat"):
            k = "palace"  # nobody who lives in a house has walls of stone that long: a wing of something great
        domed = s != "religious" and (s in ("civic", "education", "entertainment") or c in ("public", "government") or HERE.get(cc) is None and s is None and c is None) and _on_a_drum(p, A)
        if k is None and domed:
            k = "palace"  # parliaments, courts, city halls, universities: whoever put a great dome on a drum over his house gave it columns too (Havana's Capitolio had been a tower of flats)
        cols = [q for q, g in p.get("parts") or [] if g.area < 14 and ((q.get("height") or 0) - (q.get("min_height") or 0)) > 4.5 * math.sqrt(g.area) and (q.get("min_height") or 0) < .45 * (h or 1e9)]  # (what stands on the roof are pinnacles: Lübeck's Holstentor was a palace for its own)
        if k is None and len(cols) >= 6 and not GATE.search(p.get("name") or ""):
            k = "palace"
        if k == "colonnade" and not p.get("parts"):
            k = "colonnade" if A < 6000 else "palace"
        elif k == "colonnade":
            k = "palace"
        slim = h / math.sqrt(A) if h else 0
        if k is None and c in ("roof", "carport") and s in (None, "outbuilding", "commercial", "transportation") and not p.get("parts"):
            k = "canopy"
        if k is None and c in ("shelter", "bandstand") and A < 260 and not p.get("parts"):  # a roof on posts in a park (by the lake before the Petronas Towers they were huts with doors)
            k = "canopy"
        if k is None and 0.2 < h <= 1.6 and c is None and any(q.get("dataset") == "OpenStreetMap" for q in p.get("sources") or []):
            k = "platform"
        if k is None and _over_a_gate(p, A, cc):
            k = "castle tower"  # the tower over a town's inner gate, whatever its name (Rothenburg's Roederbogen had been a house of six floors, five meters wide)
        if k is None and A < 40 and slim > 2.6 and s in (None, "civic", "monument") and p.get("roof_shape") == "pyramidal":
            k = "obelisk" if slim > 5 else None
        if k in ("church", "castle", "palace") and A < 9:
            k = None
        if k == "temple" and not EAST.search(p.get("name") or "") and cc not in ASIA:  # what a western congregation calls its house
            k = "synagogue" if ZION.search(p.get("name") or "") else "church"
        if k in (None, "palace") and KEEP.search(p.get("name") or "") and A < 4000 and _turreted(p, poly):
            k = "castle"  # the White Tower, not a block of flats with domes on it
        if k == "palace" and len(cols) < 6 and not domed and not GRAND.search(p.get("name") or "") and (h > 34 or A < 700 and h < 14 or c in ("library", "theatre", "theater") and cc in NEW):
            k = None  # that high, that small, or in that new a country, and it is more likely an ordinary building of its time and place
        if k == "palace" and c == "townhall" and cc not in NEW and (spired(p) or p.get("cloth")):
            k = None  # older than columns: a hall under a belfry is put up part by part
        if k == "palace" and p.get("facade_material") in fa.LATELY and OFFICES.search(p.get("name") or ""):
            k = None  # nobody put a row of Corinthian columns before a hall of concrete blocks (Norwich)
        if k == "palace" and own == "palace" and cc == "IT" and A < 6000 and not p.get("parts") and w.place.get("locality") not in ("Venice", "Venezia") and fa.TOWN_PALACE.match(p.get("name") or ""):
            k = None  # it stands in a street like its neighbours, only grander (facades.py)
        if k in (None, "palace", "castle") and len(cols) < 6 and (rajput.known(p, A, cc, w.frame.lat, w.frame.lon) or mahals is not None and A > 900 and not p.get("name") and c is None and len(mahals.query(poly, predicate="dwithin", distance=1)) and
                                                                  rajput.known({**p, "name": "palace"}, A, cc, w.frame.lat, w.frame.lon)):
            k = "rajput"
        if arches.known(p, A, h):
            k = "triumphal arch"
        if paifang.known(p, A, h):
            k = "paifang"
        if k:
            out[i] = dict(what=k, **(dict(faces=way, sure=w.place.get("cc") in OLD_WORLD) if k == "church" and (way := faces(w, poly)) else {}))
    for q in out.values():
        if q["what"] == "mosque":
            q["qibla"] = mosques.qibla(w.frame.lat, w.frame.lon)
    from . import forecourt
    forecourt.find(w, raw, near, out)
    _arms(raw, near, out)
    # a church whose bells hang in a tower of its own, standing near by on the map, is not given another
    bells = [raw[i][1] for i, q in out.items() if q["what"] == "bell tower"]
    bells += [f.geom for f in w.data["near"].get("infrastructure", []) if TOWERS.get(f.props.get("class")) == "bell tower"]
    if bells:
        stand = shapely.STRtree(bells)
        for i, q in out.items():
            if q["what"] == "church" and len(stand.query(raw[i][1], predicate="dwithin", distance=30)):
                q["belled"] = True
    if cc == "IT":  # a church every hundred metres, and no two alike: only the greatest of a quarter gets a tower that nobody has told of
        kin = [(raw[i][1], i) for i, q in out.items() if q["what"] == "church"]
        for g, i in kin:
            if any(o.area > g.area and o.distance(g) < 220 for o, k in kin if k != i):
                out[i]["lesser"] = True
    return out


def _arms(raw, near, out) -> None:
    """The long closed galleries that carry a colonnade on, as St Peter's two arms do: of one height with it, and with its figures along the top, looking the way it opens."""
    rows = [i for i in near if out.get(i, {}).get("what") == "palace" and sum(g.area < 14 for _, g in raw[i][0].get("parts") or []) > 24]
    if not rows:
        return
    c = shapely.union_all([raw[i][1] for i in rows]).envelope.centroid
    for i in near:
        p, g = raw[i][0], raw[i][1]
        if i in rows or g.area < 300 or out.get(i, {}).get("what", "palace") != "palace" or not g.length > 9 * (wide := 2 * g.area / g.length) or wide > 14:
            continue
        if any(g.distance(raw[k][1]) < 1.5 and abs((p.get("height") or 0) - (raw[k][0].get("height") or 0)) < 2.5 for k in rows):
            q = np.asarray(shapely.minimum_rotated_rectangle(g).exterior.coords)
            d = max((q[1] - q[0], q[2] - q[1]), key=lambda v: float(np.hypot(*v)))
            n = np.array([-d[1], d[0]]) / np.hypot(*d)
            to = np.array([c.x - g.centroid.x, c.y - g.centroid.y])
            out[i] = dict(what="palace", arm=tuple(float(v) for v in (n if n @ to > 0 else -n)))


# ------------------------------------------------------------------------------------------------ things that are no building

@dataclass
class Thing:
    """A mapped object that gets a mesh of its own: a statue, a fountain, a tower, a length of town wall."""
    what: str
    poly: object
    props: dict


def _one_line(w, out) -> None:
    """The wall of a stronghold is one ring with one top line: what the map draws a few steps behind it holds up a walk or a garden and has no parapet, and along the
    ring the top keeps its level over rock and beach."""
    ring = [t for t in out if t.what == "city wall" and t.props.get("battlements") == "brackets"]
    if not ring:
        return
    mid = np.array([np.asarray(shapely.LineString(t.props["line"]).interpolate(.5, normalized=True).coords[0]) for t in ring])
    heart, tree = mid.mean(0), shapely.STRtree([shapely.LineString(t.props["line"]) for t in ring])
    outer = np.ones(len(ring), bool)
    for i, t in enumerate(ring):
        d = t.props["line"][-1] - t.props["line"][0]
        n = np.array([-d[1], d[0]]) / max(np.hypot(*d), .1)
        n = n if (mid[i] - heart) @ n > 0 else -n
        ahead = shapely.LineString([mid[i] + n * 1.5, mid[i] + n * 16])
        if any(k != i for k in tree.query(ahead, predicate="intersects")):
            outer[i] = False
            t.props |= dict(height=3.4, battlements=False)
    y = np.asarray(w.height(*mid.T))
    for i in np.flatnonzero(outer):
        by = outer & (np.hypot(*(mid - mid[i]).T) < 55)
        ring[i].props["top"] = float(max(np.median(y[by]) + 9.0, y[i] + 5.5))


def _ring(w, raw, walls) -> list[Thing]:
    """The wall round a castle on a crag, in lengths that are each level along the top, but where the map already has it."""
    out = []
    houses = shapely.STRtree([r[1] for r in raw]) if raw else None
    had = shapely.union_all([q.buffer(7) for q in walls]) if walls else None
    ways = [s.geom.buffer(surface.width_of(s) / 2 + 1.0, cap_style="flat") for s in w.data["near"].get("segment", []) if s.props.get("class") in (*surface.CARRIAGE, "pedestrian", "footway") and not surface.raised(s)]
    ways = shapely.STRtree(ways) if ways else None
    for ring, posts in castles.enceinte(w, raw):
        # (where the map knows most of it, only the gaps are filled; a stump here and there disappears in the new one)
        known = had if had is not None and had.intersection(ring).length > .4 * ring.length else None
        c = shapely.Polygon(ring).centroid
        stone = {"stone": own} if (own := gothic.local(w, c.x, c.y)) else {}
        n, name = max(8, round(ring.length / 14)), f"ward/{c.x:.0f}/{c.y:.0f}"
        for i in range(n):
            s = shapely.ops.substring(ring, i / n, (i + 1) / n, normalized=True)
            for tree in (houses, ways):
                if tree is not None and len(k := tree.query(s, predicate="intersects")):
                    s = s.difference(shapely.union_all(tree.geometries[k]))
            s = s.difference(known) if known is not None else s
            for q in getattr(s, "geoms", [s]):
                if q.geom_type != "LineString" or q.length < 1.2:
                    continue
                xy = np.asarray(q.coords)[::-1, :2]  # left to right as seen from outside
                e = np.diff(xy, axis=0)
                e = np.vstack([e, e[-1:]]) / max(q.length / max(len(e), 1), .1)
                m = np.column_stack([-e[:, 1], e[:, 0]]) / np.maximum(np.hypot(*e.T), 1e-6)[:, None]
                foot = np.min([w.height(*(xy + m * k).T) for k in (.6, 2.0, 3.5)], 0) - .7
                yard = float(np.median(w.height(*(xy - m * 5.0).T)))  # the houses look over their wall: it is a parapet to the yard behind it, and most of what one sees of it from below holds that yard up
                top = float(np.clip(np.max(w.height(*(xy - m * 2.5).T)) + 1.3, foot.min() + 3.6, foot.min() + 11.0))  # (where the ground climbs on behind it, the crag looks over it)
                out.append(Thing("ward wall", q.buffer(.7, cap_style="flat"), {"line": xy, "top": round(top / .4) * .4, "foot": foot, "yard": yard, "wall_of": name, **stone}))
        ours = [t for t in out if t.what == "ward wall" and t.props["wall_of"] == name]
        for _ in range(3):  # its top runs on: from one length to the next never more than a man's height
            for t in ours:
                by = [q.props["top"] for q in ours if q is not t and q.poly.distance(t.poly) < 15]
                if by:
                    t.props["top"] = max(t.props["top"], min(round((max(by) - 1.2) / .4) * .4, round((float(t.props["foot"].min()) + 12) / .4) * .4, round((t.props["yard"] + 5) / .4) * .4))
        for p in posts:
            if houses is None or not len(houses.query(shapely.Point(p), predicate="dwithin", distance=3)):
                y = [t.props["top"] for t in out if t.what == "ward wall" and t.props["wall_of"] == name and t.poly.distance(shapely.Point(p)) < 3]
                if y:
                    out.append(Thing("ward turret", shapely.Point(p).buffer(1.4, quad_segs=5), {"top": max(y), "wall_of": name, **stone}))
    return out


def _spouts(w, found: list[Thing]) -> None:
    """Where the map has a point for every jet, in a pool or a square of them, each is a spout and no fountain with a basin of its own."""
    some = [t for t in found if t.what == "fountain" and t.poly.area < 9 and t.props.get("class_") == "fountain"]
    if not some:
        return
    c = shapely.centroid([t.poly for t in some])
    pools = [f.geom for f in w.data["near"].get("water", []) if f.geom.area > 12]
    wet = set(shapely.STRtree(pools).query(c, predicate="intersects")[0].tolist()) if pools else set()
    tree, level, under = shapely.STRtree(c), (w.data.get("water_level") or [None])[0], (w.data.get("wet") or {}).get(0)
    level = None if under is None else level
    for i, t in enumerate(some):
        n = len(tree.query(c[i], predicate="dwithin", distance=14))
        if n > 2 or i in wet:
            t.poly, t.props["spouts"] = t.poly.centroid.buffer(.5, quad_segs=3), n
            if level is not None:  # it leaves the water, not the bed under it
                r, k = (int(v) for v in np.clip(np.rint(np.ravel(w.grids[0].rc(c[i].x, c[i].y))), 0, w.grids[0].n - 1))
                if under[r, k]:
                    t.props["pool"] = float(level[r, k])


def _tallest(p: dict) -> float:
    """How high the highest of a building's own parts stands."""
    return max(float(q.get("height") or 0) for q in (p, *(q for q, _ in p.get("parts") or ())))


def modern(t: dict, name: str | None) -> bool:
    """Is a sculpture of the map's one of our own time that shows nobody?"""
    from . import towers
    if t.get("artwork_type") != "sculpture" or t.get("memorial") or t.get("historic") or t.get("artwork_subject") or t.get("subject") or towers.of_whom(dict(name=name, tags=t)) != "m" or re.search(r"bronze|stone|marble|granite|wood", str(t.get("material") or ""), re.I):
        return False
    year = re.search(r"\b(1[5-9]\d\d|20\d\d)\b", str(t.get("start_date") or ""))
    if re.search(r"steel|alumin|cor-?ten|fib(re|er)glass|concrete", str(t.get("material") or ""), re.I):
        return not year or int(year[1]) >= 1945
    # (a name of two or three words in capitals may be somebody's, and a likeness is cast to this day)
    return bool(year) and int(year[1]) >= 1955 and not re.fullmatch(r"(the )?[^\W\d_]+\.?( [A-ZÀ-Þ]\w*\.?){1,3}|.*\b(statue|bust|monument|memorial|president|general|king|queen|captain|mayor)\b.*", name or "", re.I if re.search(r"statue|bust|monument|memorial|president|general|king|queen|captain|mayor", name or "", re.I) else 0)


def things(w, raw) -> list[Thing]:
    """Statues, fountains, towers and town walls of the near square, less what stands there as a building already."""
    from . import marvels, spans, things as by_hand
    g, taken = w.grids[0], [hull for _, hull in by_hand.over(w)]
    taken += [q["poly"].buffer(2) for q in w.data.get("tombs") or [] if q.get("sort") == "tower"]  # (a minaret that registan.py has built)
    tree = shapely.STRtree([r[1] for r in raw]) if raw else None
    out: list[Thing] = []
    for r in raw:
        r[0].pop("saints", None)
    roads = [s.geom.buffer(surface.width_of(s) / 2 + .8, cap_style="flat") for s in w.data["near"].get("segment", []) if s.props.get("class") in surface.CARRIAGE and not surface.raised(s)]
    roads = shapely.STRtree(roads) if roads else None
    walls = [f.geom for f in w.data["near"].get("infrastructure", []) if f.props.get("class") in ("city_wall", "castle_wall")]
    runs = [r for u in [shapely.union_all([q.buffer(3) for q in walls])] for r in getattr(u, "geoms", [u])] if walls else []
    rim = shapely.concave_hull(shapely.union_all(walls), ratio=.3) if walls else None
    small = castles.stronghold(w, walls)  # a stronghold that held out in the Hundred Years' War, and was given the parapet of its day
    palace = [r[1] for r in raw if r[0].get("eastern")] if (getattr(w, "place", None) or {}).get("cc") in ("CN", "TW", "KR", "VN") else []
    palace = shapely.union_all(palace) if len(palace) > 5 else None
    for f in w.data["near"].get("infrastructure", []):
        p, c = f.props, f.geom.centroid
        t = dict(p.get("source_tags") or [])
        if not bool(g.contains(c.x, c.y, 6)) or any(q.contains(c) for q in taken):
            continue
        num = lambda k: float(m[0]) if (m := re.findall(r"[-+]?\d+\.?\d*", str(t.get(k, "")))) else None
        cls, spot = p.get("class"), f.geom.geom_type == "Point"
        what = None
        if cls == "artwork" and t.get("artwork_type") in ("statue", "sculpture", "bust") or t.get("memorial") in ("statue", "bust", "stele") and spot:
            what = "sculpture" if spot and modern(t, f.name) else "statue"
        elif cls == "fountain" or t.get("amenity") == "fountain" and cls not in ("drinking_water",):
            what = "fountain"
        elif t.get("man_made") == "obelisk" and cls != "street_lamp" or t.get("memorial") == "obelisk":
            what = "obelisk"
        elif t.get("memorial") == "column" or t.get("monument") == "column":
            what = "column"
        elif cls in ("city_wall", "castle_wall") or t.get("barrier") == "city_wall":
            what = "city wall"
        elif cls in TOWERS:
            what = TOWERS[cls]
        if what is not None and what != "city wall" and marvels.holds(w, c):
            continue
        if what is None or p.get("is_underground") or t.get("location") in ("underground", "indoor") or t.get("indoor") == "yes":
            continue
        high, low = num("height") or p.get("height"), num("min_height") or 0.0
        if low < 1 and tree is not None and what not in ("statue",):
            hit = tree.query(f.geom if not spot else f.geom.buffer(0.5), predicate="intersects")
            if what != "city wall" and any(spot or raw[q][1].intersection(f.geom).area > 0.3 * f.geom.area for q in hit):
                continue
        if low >= 1 and tree is not None and what.endswith("tower") and any(_tallest(raw[q][0]) > .8 * (high or 0) for q in tree.query(c, predicate="intersects")):
            continue  # the top of a tower that its building's own parts tell already (Ulm's stood in a white lighthouse)
        if what == "statue" and low < 1 and tree is not None and len(tree.query(f.geom, predicate="intersects")):
            continue  # indoors, or in a court nobody mapped
        if what == "statue" and low < 1 and tree is not None and any(raw[q][0].get("subtype") == "religious" and raw[q][1].area > 2500 and raw[q][1].distance(c) < 5 for q in tree.query(c.buffer(5))):
            continue  # a map's dot for a saint on the front of a cathedral or just inside its doors: on a block of its own it barred the way in (Milan)
        if not high and what == "castle tower" and any(q.distance(f.geom) < 4 for q in walls):
            high = 9.5  # a tower in a town's wall looks along it, and is seldom half as high again
        props = dict(class_=cls, height=high, min_height=low, direction=num("direction"), name=f.name, tags=t)
        if what in ("city wall", "castle tower") and (own := gothic.local(w, c.x, c.y)):
            props["stone"] = own
        if what == "city wall":
            if not high:  # what goes round a town was built against an army; a short piece is what is left of it, or bounds a garden
                props["height"] = high = 7.0 if sum(q.length for q in walls if any(r.intersects(f.geom) and r.intersects(q) for r in runs)) > 400 else 3.2
                if high > 5 and (c := f.geom.interpolate(.5, normalized=True) if f.geom.geom_type == "LineString" else c).within(rim) and rim.boundary.distance(c) > 14:
                    props |= dict(height=(high := 5.0), battlements=False)  # terraces and walks within the town: teeth stand on its outermost wall alone
            if dzong.here(w):  # round a palace of Tibet: whitewashed, a dark red band under its coping, and no teeth
                props |= dict(battlements=False, whitewashed=True)
            if high > 5 and props.get("battlements") is not False and small:
                props["battlements"] = "brackets"
            if not -30 < w.frame.lon and "battlements" not in props:  # (America's towns were walled when armies had cannon: Quebec, Cartagena and Campeche have parapets and no teeth)
                props["battlements"] = False
            props["wall_of"] = p.get("id")
            props |= {k: p[k] for k in ("thick", "facade_color", "facade_material") if p.get(k)}
            if (w.place.get("cc") or "") in ("RU", "BY", "UA") and str(p.get("id") or "").startswith("wall of "):  # brick, by builders from Milan
                props["forked"] = True
            half = p.get("thick") or (0.9 if (high or 7) > 5 else 0.4)
            for l in getattr(f.geom, "geoms", [f.geom]):
                ln = l if l.geom_type == "LineString" else None if l.geom_type != "Polygon" else l.exterior
                if ln is None or ln.length < 3:
                    continue
                inn = ln.intersection(shapely.box(g.cx - g.half, g.cz - g.half, g.cx + g.half, g.cz + g.half)).simplify(0.4)
                if roads is not None and len(cut := roads.query(inn, predicate="intersects")):  # its gates, long since widened for the traffic
                    inn = inn.difference(shapely.union_all(roads.geometries[cut]))
                for q in getattr(inn, "geoms", [inn]):
                    if q.geom_type != "LineString" or q.length < 3:
                        continue
                    k = max(1, round(q.length / 24))  # pieces short enough to follow the ground
                    for i in range(k):
                        s = shapely.ops.substring(q, i * q.length / k, (i + 1) * q.length / k)
                        xy = np.asarray(s.coords)[:, :2]
                        way = xy[-1] - xy[0]
                        side = s.interpolate(.5, normalized=True)
                        town = rim is not None and rim.contains(shapely.Point(side.x - way[1] / max(np.hypot(*way), .1) * 4, side.y + way[0] / max(np.hypot(*way), .1) * 4))
                        out.append(Thing(what, s.buffer(half, cap_style="square"), {**props, "line": xy, "inner": 1 if town else -1}))
            continue
        if what == "statue" and low > 1 and tree is not None and len(on := tree.query(c, predicate="intersects")):  # up on a roof: on its parapet, not over the edge of it
            host, inset = raw[on[0]], .16 * max((high or low + 3) - low, 1.0) + .3
            if (edge := host[1].exterior if host[1].geom_type == "Polygon" else host[1].boundary).distance(c) < inset:
                a = edge.interpolate(edge.project(c))
                n = np.array([c.x - a.x, c.y - a.y])
                n = n / np.hypot(*n) if np.hypot(*n) > .02 else np.array([host[1].centroid.x - a.x, host[1].centroid.y - a.y]) / max(a.distance(host[1].centroid), .1)
                if host[1].contains(q := shapely.Point(a.x + n[0] * inset, a.y + n[1] * inset)):
                    c = q
            host[0].setdefault("saints", []).append((c.x, c.y))
            props["host"] = host[0]
        r = {"statue": 0.6, "sculpture": 1.6, "fountain": 1.6, "obelisk": 1.0, "column": 1.0, "bell tower": 2.5, "castle tower": 3.5, "lighthouse": 3.0, "minaret": 1.5, "water tower": 4.5, "chimney": 1.8, "silo": 3.0, "tank": 6.0, "windmill": 3.5, "observation": 3.5, "cooling tower": 30.0}[what]
        shape = c.buffer(r, quad_segs=4) if spot or f.geom.geom_type != "Polygon" else f.geom
        if shape.area < 0.5:
            shape = c.buffer(r, quad_segs=3)
        if what == "statue" and low < 1 and not f.name and palace is not None and palace.distance(c) < 45:  # nobody's bronze likeness stands before the Hall of Supreme Harmony
            continue  # (and our lion is a lying one of the West, no guardian with a ball under its paw)
        out.append(Thing(what, shape, props))
    from . import towers
    pools = shapely.unary_union([q.poly for q in out if q.what == "fountain" and q.poly.area > 1.5])
    marble = ((getattr(w, "place", None) or {}).get("cc") or "") in ("IT", "VA", "GR", "SM")
    for q in out:  # nobody in a coat of bronze stands in a basin, nor nameless on a square of Italy: those are gods and saints, of marble
        if q.what == "statue" and (not pools.is_empty and pools.buffer(.5).contains(q.poly.centroid) or marble and (not towers.known(q.props) or towers.of_whom(q.props) == "robed") or towers.of_whom(q.props) == "a"):
            q.props["marble"] = True
    ways = [f.geom for f in w.data["near"].get("segment", []) if f.geom.geom_type == "LineString" and f.props.get("subtype", "road") == "road" and f.props.get("class") not in ("steps", "service") and f.geom.length > 8] if any(q.what == "statue" for q in out) else []
    street = shapely.STRtree(ways) if ways else None
    for q in out:  # one looks at whoever comes by: across the bridge on whose wall it stands, or over the street (they had looked wherever chance had it)
        if q.what == "statue" and street is not None and q.props.get("direction") is None and (q.props.get("min_height") or 0) < 1:
            c = q.poly.centroid
            i = street.query_nearest(c, max_distance=30, all_matches=False)
            if len(i) and (at := ways[int(i[0])].interpolate(ways[int(i[0])].project(c))).distance(c) > 1.2:
                q.props["direction"] = math.degrees(math.atan2(at.x - c.x, c.y - at.y)) % 360
    for q in out:  # figures round the rim of a fountain are smaller than one on a square, and where they stand there is no bowl over bowl (Zagreb's angels were giants under a waterfall)
        if q.what == "fountain" and q.poly.area > 6 and (by := [t for t in out if t.what == "statue" and q.poly.buffer(.5).contains(t.poly.centroid)]):
            q.props["peopled"] = len(by)
            for t in by if len(by) > 1 else ():
                t.props.setdefault("height", None)
                t.props["height"] = t.props["height"] or 2.3
    _spouts(w, out)
    _one_line(w, out)
    out += _ring(w, raw, walls)
    for q in out:  # a row of them along one roof was carved from one stone
        if host := q.props.pop("host", None):
            q.props["company"] = len(host["saints"])
    out += [Thing("paifang", shape, props) for shape, props in paifang.find(w, raw)]
    out += [Thing("torii", shape, props) for shape, props in gates.find(w, raw)]
    out += [Thing("steps", shape, props | embank.before_a_church(w, shape)) for shape, props in stairs.things(w)]
    out += [Thing("sea wall", shape, {**props, "sea": -w.origin_elevation}) for shape, props in quays.things(w)]
    out += [Thing("terrace wall", shape, {**props, "earth": drywall.earth(w, props["line"])}) for shape, props in drywall.things(w)]
    out += [Thing("garden wall", shape, props | embank.before_a_church(w, shape)) for shape, props in fences.things(w)]
    out += [Thing("embankment", shape, props) for shape, props in embank.things(w)]
    out += [Thing("bridge", shape, props) for shape, props in spans.things(w)]
    eastern.fitted(w, out)
    return out


# ------------------------------------------------------------------------------------------------ how it looks there

ORTHODOX = re.compile(r"orthodox|serbian|greek|russian|ukrain|byzant|святого|святой|церк|храм|собор|црква|ναός|biserica", re.I)
ARMENIAN = re.compile(r"armen|եկեղեցի|georgian|ეკლესია|ტაძარი|apostolic", re.I)
TWINS = re.compile(r"sant['’ ]?agnese in agone|trinit[àa] dei monti|sant['’ ]?atanasio|superga|santa maria maggiore|santissima annunziata", re.I)  # Baroque churches with a bell tower on either hand
PLAIN = re.compile(r"baptist|methodist|gospel|pentecost|adventist|quaker|friends|jehovah|kingdom hall|evangel|missionary|assembly|nazarene|gmeinde|gemeinde|tabernacle|christian science", re.I)


# words cut into a front, as anybody can read them there
# what is written on them; a stroke where the frieze steps and the words were cut in two
INSCRIBED = {"st peter's basilica": "IN/HONOREM/PRINCIPIS·APOST/PAVLVS·V·BVRGHESIVS·ROMANVS/PONT·MAX·AN·MD/CXII·PONT/VII", "pantheon": "M AGRIPPA L F COS TERTIVM FECIT",
             "panthéon": "AUX GRANDS HOMMES LA PATRIE RECONNAISSANTE", "la madeleine": "D O M SVB INVOC S M MAGDALENAE"}


def inscribed(tags: dict) -> str:
    """What stands on its front, whatever language the map has its name in."""
    names = tags.get("names") or {}
    all_ = [tags.get("name"), names.get("primary"), *(dict(names.get("common") or []).values())]
    plain = {str(n).lower().replace("saint ", "st ").replace("’", "'") for n in all_ if n}
    return next((t for k, t in INSCRIBED.items() if k in plain), "")


CHAPEL = re.compile(r"(the )?\w*\s?\b(cappella|chapelle|capilla|capela|ermita|kapelle|chapel)\b", re.I)


def _turreted(p, poly) -> bool:
    """Four square stone walls with a turret at three corners or more that rises over them: a strong tower."""
    parts = p.get("parts") or []
    body = max(parts, key=lambda q: q[1].area, default=None)
    if body is None or body[1].area < .6 * poly.area or not 8 < (body[0].get("height") or 0) < 45 or "stone" not in str(body[0].get("facade_material") or p.get("facade_material")):
        return False
    turrets = [g for q, g in parts if 6 < g.area < 90 and (q.get("height") or 0) > body[0]["height"] + 2 and (q.get("min_height") or 0) < 1 and g.distance(body[1].exterior) < 1]
    return len(turrets) >= 3


def _weathered(c: str, most: float = 1.2) -> str:
    """A church's pale stone after centuries outdoors: hardly warmer than gray (photos have it at 1.09 to 1.2 of red to blue), whatever yellow the map was told. Red sandstone stays red."""
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    if r > 1.25 * g and (y := .3 * r + .59 * g + .11 * b) > 100:  # "salmon", says the map of Strasbourg: sandstone of that hue is far darker, and half gray
        return "#" + "".join(f"{round((.62 * v + .38 * y) * k * 94 / y):02x}" for v, k in ((r, 1), (g, 1), (b, .9)))
    if r <= most * b or r > 1.17 * g or r < 90:
        return c
    y, k = .3 * r + .59 * g + .11 * b, (r - most * b) / (r - most * b + (most - 1) * (.3 * r + .59 * g + .11 * b))
    return "#" + "".join(f"{round(v + (y - v) * k):02x}" for v in (r, g, b))


OFFICES = re.compile(r"\b(city|town|county|shire|civic|municipal|council)\b.*\b(halls?|cent(er|re)|offices?|building)\b|librar|rathaus|stadhuis|gemeentehuis|mairie|h[oô]tel de ville|ayuntamiento|rådhus|r[aá]dhus", re.I)
PORCHED = re.compile(r"mus[eé]|theat|teatr|théât|op[eé]r|court|justi[czt]|parliament|parlament|librar|bibliot|universit|exchange|borse|bourse|bolsa|pantheon|madeleine|glypt|gall?er|academ", re.I)  # who built temple fronts in the old world: a town hall or a palace has its columns flat on the wall, if any (Nuremberg's became a Greek temple)


def _untold(l: Look, lesser: bool) -> Look:
    """An Italian church of which nobody says that it has a tower or a dome. Every one in Rome had got a shaft of fifty metres under a cap of blue-green copper, three in a row
    behind the Colosseum: now the chief one of a quarter has a square tower half as high again as its roof, tiled like it, and the rest hang their bell in a gable."""
    if lesser:
        return replace(l, tower="" if l.tower else l.tower, dome="", tall=min(l.tall, .85))
    if l.tower in ("beside", "back"):
        l = replace(l, stem=min(l.stem, 1.2), slim=min(l.slim, .42) if l.cap == "pyramid" else l.slim)
    return replace(l, tiled=l.cap == "pyramid", tall=min(l.tall, .85), dome="" if l.dome == "dome" and not l.grand else l.dome)


DOMED = {"britain": (("#d3cec2", "#cdc8bb"), ("#dedad0",), ("#858c90", "#8d9498")), "france": (("#cfc5b0", "#c9bea8"), ("#dad2c0",), ("#6c7478", "#747c80"))}  # walls, trim, the lead of the dome


def _on_a_drum(p: dict, poly_area: float) -> bool:
    """Does the map draw a great round dome high over it? Then its masons had been to Rome, whatever the country built before (St Paul's, the Invalides and the Pantheon stood in pointed windows and buttresses)."""
    parts = ms.ringed(p.get("parts") or [])
    wide = [g for q, g in parts if q.get("roof_shape") in ("dome", "onion", "round") and .03 * poly_area < g.area < .62 * poly_area and g.area > 130 and shapely.area(g) > .8 * g.length ** 2 / (4 * math.pi)
            and (q.get("height") or 0) - (q.get("roof_height") or .5 * math.sqrt(g.area)) > (22 if g.area > 280 else 36)]
    return bool(wide) and max(q.get("height") or 0 for q, _ in parts) > 45


def _columned(p: dict) -> bool:
    """Do slim posts carry a porch or a roof there, six of them at least? No Gothic mason built that (the Madeleine had been a box with pointed windows)."""
    parts = p.get("parts") or []
    posts = [(q["height"], g.centroid) for q, g in parts if g.area < 14 and 8 < (q.get("height") or 0) < 40 and q["height"] - (q.get("min_height") or 0) > 4.5 * math.sqrt(g.area)]
    return any(sum(abs(h - q["min_height"]) < 1.6 and g.distance(c) < 1 for h, c in posts) > 5 for q, g in parts if (q.get("min_height") or 0) > 6 and g.area > 30)


def look(what: str, p: dict, where: str, area: float, seed: int, cc: str = "", lat: float = 45.0, lon: float | None = None) -> tuple[Look, fa.Family]:
    """The habits of a region for this kind of building, and the family that colours it."""
    r = np.random.default_rng(seed + 77)
    name = p.get("name") or ""
    pick = lambda *o: o[int(r.integers(len(o)))]
    F = fa.FAMILIES["church"]
    if what == "bridge":
        from . import spans
        return Look(what), spans.family(p["bridge"], where, F)
    if what == "commune":
        return Look(what), communes.family(*p["at"], p)
    if what == "rajput":
        s = rajput.stone(lat, 80.0 if lon is None else lon)
        return Look(what), replace(F, walls=s, skin=fa.STUCCO if s[0] in rajput.PLASTERED else fa.ASHLAR, stain=.12, trim=tuple(rajput.lighter(c) for c in s), roof=s, accent=("#4a3322",), sash=("#4a3322",))
    if what == "loggia":
        return Look(what), loggia.family(cc, *p["at"], p)
    if what == "church":
        l, f = _church(name, p, where, area, r, pick, F, cc, lat, lon)
        vast = l.arch == 2 and not l.order and not l.dome and any(q.get("roof_shape") in ("dome", "onion") and g.area > 600 for q, g in p.get("parts") or [])  # (Copenhagen's Marble Church, round-arched as the parishes of the country are)
        if (vast or l.arch == 3 or cc == "RU" and area > 2000 and (_columned(p) or any(q.get("roof_shape") == "dome" and g.area > (200 if lat > 59 and area > 4000 else 600) for q, g in p.get("parts") or []))) and ((domed := _on_a_drum(p, area)) or _columned(p)):
            walls, trim, lead = DOMED.get(where, (f.walls if f.skin != fa.BRICK else ("#c9bfaa",), f.trim, ("#c79a35",) if cc == "RU" else ("#7fa592", "#76998a")))
            f = replace(f, walls=walls, trim=trim, accent=lead, skin=fa.STUCCO if p.get("facade_material") == "plaster" else fa.ASHLAR, cornice=(.4, .6), eaves=.4)
            l = Look("church", cap="dome", slim=1.0, stem=1.2, tower=None, pitch=.5, order=True, dome="dome" if domed else "", sheet=True, ribs=True, glass=.22, high=.36, tall=1.15, aisles=True, portico=True, grand=True, statues=True, cote=False)
        if cc == "IT" and where == "italy" and area < 4000:
            l = _untold(l, bool(p.get("lesser")))
        if area > 1800 and where in GREAT and lat < 52.5 and (high := max((q for q, _ in p.get("parts") or [] if q.get("height")), key=lambda q: q["height"], default=None)) and high["height"] > 84 and high.get("roof_shape") in (None, "flat", "pyramidal", "cone"):
            # between the Alps and the North Sea nothing but a Gothic minster ever stood that high: Ulm, Freiburg, Regensburg, Antwerp, Vienna, Zagreb. Stone to the tip of the spire
            own = p.get("facade_material") in ("brick", "plaster")
            f = f if own or f.skin == fa.ASHLAR else replace(f, walls=("#b5a78c", "#bcae93", "#aa9d84"), skin=fa.ASHLAR, trim=("#c6baa0", "#c0b399"))
            l = replace(l, arch=3, buttress=True, pins=True, strips=False, order=False, lace=not own, tower="front", cap="broach", pitch=max(l.pitch, 1.2), aisles=True, rose=cc in ("FR", "MC"))
        if f.skin == fa.ASHLAR and where not in ("italy", "iberia", "greece", "levant", "arid", "latin"):  # (the south's is golden)
            if told := re.fullmatch(r"#[0-9a-fA-F]{6}", (p.get("facade_color") or "").strip()):  # what the map calls it, as the weather has left it
                f, l = replace(f, walls=(told[0],)), replace(l, laid=True)
            f = replace(f, walls=tuple(map(_weathered, f.walls)), trim=tuple(map(_weathered, f.trim)))
            if (not told or (rgb := [int(told[0][i:i + 2], 16) for i in (1, 3, 5)])[0] > 1.4 * rgb[2]) and 47.5 < lat < 50.1 and lon is not None and 7.3 < lon < 9.4:  # the red sandstone of the upper Rhine, the Palatinate and the Main (Freiburg, Speyer, Worms, Basel over the river)
                f, l = replace(f, walls=("#74503f", "#6b473a", "#7e5848"), trim=("#a48473", "#97766a")), replace(l, laid=True)
            rgb = lambda c: [int(c[i:i + 2], 16) for i in (1, 3, 5)]
            if (wall := rgb(f.walls[0]))[0] > 1.4 * wall[2]:  # carved out of the same red stone as the wall, and only a little paler where hands and rain have kept it clean (Strasbourg's had cream lace on it)
                f = replace(f, trim=tuple("#" + "".join(f"{round(.66 * w + .34 * v):02x}" for w, v in zip(wall, rgb(t))) for t in f.trim))
        if area > 1500 and (known := counted(lat, lon)):
            l = replace(l, known=known, rose=l.rose and known.get("middle") != "window" or known.get("middle") in ("rose", "roses"))
            if known.get("stone"):
                f, l = replace(f, walls=(known["stone"],), trim=tuple("#" + "".join(f"{round(int(known['stone'][i:i + 2], 16) * .82 + 255 * .18):02x}" for i in (1, 3, 5)) for _ in f.trim)), replace(l, laid=True)
            if known.get("classical"):  # two square towers over a wall of columns
                l = replace(l, arch=2, order=True, tower="twin", cap="flat", slim=4.4, crown=False, columns="doric", buttress=False, pins=False, rose=False, lace=False, strips=False, portico=True, quoins=False, pitch=min(l.pitch, .45))
            if known.get("vaulted"):  # domes and roofs of the stone of the walls
                f = replace(f, roof=f.walls, accent=f.walls, roof_skin=fa.ASHLAR)
                l = l if known["vaulted"] == "domes" else replace(l, arch=2, buttress=False, pins=False, grand=False, portico=False, statues=False, order=False, strips=False)
        if p.get("class") == "chapel" or CHAPEL.match(p.get("name") or ""):  # the Sistine Chapel has no bell tower: at most a small bell hangs over the gable
            l = replace(l, tower="" if l.tower and area < 400 else None)
        return l, f
    if what in ("palace", "colonnade", "column", "obelisk", "triumphal arch", "synagogue"):
        base = fa.FAMILIES["civic"]
        warm = where in ("italy", "iberia", "latin", "greece", "levant", "arid", "france", "caucasus", "balkans")
        f = replace(base, walls=("#d9cbb0", "#cfc0a2", "#ddd2bb", "#c9b896") if warm else base.walls, trim=("#e4dac4", "#ddd1b8") if warm else ("#ddd8cb", "#cfc9bb"), sash=("#4a4640", "#5b5046"), roof=("#a4603f", "#9a5a3c", "#b0704c") if warm else ("#5a5f62", "#4b4e54", "#7fa592"),
                    roof_skin=fa.TILE if warm else fa.SEAM, accent=("#8d979b", "#99a2a4") if warm else ("#7fa592", "#8a8f90"), cornice=(.7, 1.0))
        hung = what == "palace" and any(2.4 < (q.get("min_height") or 0) < 9 and g.area > .8 * area for q, g in p.get("parts") or [])
        if hung and where in ("italy", "france", "germany", "low", "alps", "east_europe") and p.get("facade_material") != "brick":  # a hall of the Middle Ages on open arches (classical.broletto): bare stone
            f = replace(f, walls=("#b3a589", "#aa9c82", "#b9ac93"), trim=("#c4b99f", "#bfb298"), skin=fa.ASHLAR)
        elif what == "palace" and where == "italy" and p.get("facade_material") not in ("stone", "marble", "travertine", "limestone", "brick"):
            f = replace(f, walls=("#d3a876", "#cf9f6c", "#d9b98c", "#c99a72", "#dcc39a"), skin=fa.STUCCO)  # limewashed over brick, and only the frames and corners in stone
        elif what in ("palace", "colonnade") and where == "italy" and p.get("facade_material") != "brick":
            f = replace(f, walls=("#d0c0ac", "#d3c4b1", "#cbbba6"), trim=("#dcd4c5", "#d8cfbf"))  # travertine, as the great churches
        if what == "obelisk":
            f = replace(f, walls=("#a98a7a", "#b59a8b", "#c2b5a5"), trim=("#cfc6b6",), skin=fa.STUCCO)  # one smooth stone, without a joint
        if what == "synagogue":
            f = replace(f, walls=("#b98d68", "#c9ab84", "#a8755a"), skin=fa.BRICK, arch=2)
            return Look("church", tower=None, cap="dome", dome="dome" if area > 350 else "", sheet=True, rose=True, order=False, strips=True, quoins=False, cote=False, cross="none", pitch=.5, old=False, clock=False), f
        grand = area > 2500 or what == "colonnade"
        if p.get("arm"):
            return Look(what, order=True, columns="doric", statues=True, portico=False, ribs=True, sheet=True, arch=2, tower=None, cross="none"), f
        palazzo = what == "palace" and where == "italy"  # a town palace there is a plain block with framed windows; temple fronts are for churches and for further north
        return Look(what, order=not palazzo, columns="doric" if palazzo else pick("corinthian", "corinthian", "ionic") if grand else pick("doric", "corinthian"), statues=grand and warm and not palazzo, portico=area > 500 and not palazzo and (where not in fa.OLD_WORLD or bool(PORCHED.search(f"{p.get('class')} {p.get('name')}"))), ribs=True, sheet=True, arch=2, tower=None, cross="latin" if p.get("subtype") == "religious" or what == "obelisk" and where == "italy" else "none"), f  # the popes set a cross on each of Rome's
    if what == "storied tower":
        return Look(what, tower=None, arch=3, buttress=True, spot=(lat, lon, cc)), replace(look("church", p, "low", 900, seed, cc, lat, lon)[1], skin=fa.BRICK, walls=(storied.BRICK,))
    if what == "civic tower":  # as its town hall is: brick up north, ashlar further south
        base = look("palace", p, where, area, seed, cc, lat)[1]
        if where in ("north", "low", "britain"):
            base = replace(base, walls=("#8a4a38", "#9b5743", "#7d4637"), skin=fa.BRICK, trim=("#d3cbb9", "#c9c0ac"))
        else:
            base = replace(base, skin=fa.ASHLAR if where != "italy" else fa.BRICK, walls=base.walls if where != "italy" else ("#a8714f", "#b07a58", "#9c6a4c"))
        if where == "low" or cc == "BE" or cc == "FR" and lat > 49.8:  # the belfries of the cloth towns, of yellow brick and pale stone
            return Look(what, clock=True, tower="belfry"), replace(base, walls=("#b39a72", "#a98f68", "#ba9f76") if p.get("height", 0) > 60 else base.walls, accent=("#7fa592", "#86aa98", "#6f9a88"))
        return Look(what, clock=True), replace(base, accent=("#7fa592", "#86aa98", "#6f9a88"))
    if what == "tomb":
        return Look("tomb"), replace(F, walls=("#cfc8ba", "#c6beae", "#d4cdbf"), skin=fa.ASHLAR, trim=("#ddd7ca",), accent=("#7d858b",), roof=("#7d858b",), roof_skin=fa.SEAM)
    if what == "mosque":
        white = where in ("greece", "balkans", "se_asia", "tropics", "s_asia")
        if cc in OTTOMAN:  # grey stone, thin minarets with pointed hats, and lead over every dome (Istanbul's had been of orange tiles)
            plaster = re.search(r"ayasofya", name, re.I)
            f = replace(F, walls=("#c9a183",) if plaster else ("#b8b0a2", "#c1baad", "#b0a899"), skin=fa.STUCCO if plaster else fa.ASHLAR, trim=("#cdc6b8", "#c4bdae"), accent=("#7d858b",), cornice=(.35, .5), roof=("#7d858b", "#848b90"), roof_skin=fa.SEAM, wh=2.6)
            return Look("mosque", dome="low", sheet=True, ribs=False, tower="pencil", cross="crescent", columns="doric"), f
        if cc in ("MA", "EH") and re.sub(r"[^a-z]", "", str(p.get("roof_shape") or "").lower()) not in ("dome", "onion"):  # aisles under tiles, green in the great cities, red in the hills of the north; the walls as the town's
            north = lat > 34.6 and (lon or 0) > -5.9
            south = lat < 32.2
            f = replace(F, walls=("#e9e4d8", "#e4ddcd") if not south else ("#cf9a76", "#d3a481"), skin=fa.STUCCO, trim=("#ece6d8", "#dfd3b8") if not south else ("#d9b08e",), accent=("#2f7a5a", "#3a8a68"), cornice=(.15, .2), roof=("#a4623f", "#9a5a3c") if north else ("#3a7a5c", "#2f6b50"), roof_skin=fa.TILE, wh=2.0)
            return Look("mosque", dome="naves", sheet=True, tower="square", glass=.16, high=.3, cross="crescent", columns="doric"), f
        f = replace(F, walls=("#e9e4d8", "#e2dac8") if white else ("#dcc9a2", "#d3bd93", "#e4d6b8"), skin=fa.ASHLAR if where == "greece" else fa.STUCCO, trim=("#ece6d8", "#dfd3b8"), accent=("#8d979b",) if where in ("greece", "balkans") else pick(("#3f8f7a",), ("#c9a23a",), ("#d9cfb8",), ("#4a90a0",)), cornice=(.35, .5), roof=("#8a8f90",), roof_skin=fa.SEAM, wh=2.6)
        over = "low" if where in ("greece", "balkans") else "dome"
        if not any(q.get("roof_shape") in ("dome", "onion", "round") for q, _ in p.get("parts") or []):  # a neighborhood's own is a plain hall: with nothing over it where the map says that its roof is flat, else a small dome
            over = "" if p.get("roof_shape") == "flat" else "low" if area < 260 else over
        return Look("mosque", dome=over, sheet=True, ribs=where not in ("greece", "balkans"), tower={"greece": "pencil", "balkans": "pencil", "iberia": "square"}.get(where, "square" if cc in ("MA", "DZ", "TN", "ES", "LY") else "tiered"), cross="crescent", columns="doric"), f
    if what == "temple":
        thai = cc in ("TH", "LA", "KH", "MM")
        indian = cc in ("IN", "NP", "LK", "BD", "ID", "MU", "FJ", "TT", "GY") or "mandir" in name.lower()
        f = replace(F, walls=("#eee8da", "#e4dcc8") if thai else ("#e6d3b0", "#d9a679", "#eae2d2") if indian else ("#d8cbb2", "#eae4d6"), skin=fa.STUCCO, trim=("#7b2f26", "#8e3527", "#5b4029") if not (thai or indian) else ("#c9a23a", "#eae2d2"), accent=("#c9a23a", "#8e3527"), roof=("#a4522f", "#b5652f", "#3f6a4a") if thai else ("#4b4e54", "#55585c", "#3f4a45"), roof_skin=fa.TILE)
        if p.get("eastern"):
            return Look("temple", cap="tiers", tower="pagoda", pitch=.56 if p["eastern"]["great"] else .62, cross="none"), eastern.family(f, p)
        return Look("temple", cap="spire" if indian else "tiers", tower="chedi" if thai else "shikhara" if indian else "pagoda", pitch=1.15 if thai else .62, cross="none"), f
    if what == "castle":
        soft = where in ("france", "germany", "east_europe", "alps", "north") and area > 700 and not re.search(r"ruin|fort|festung|burg\b", name, re.I)
        f = replace(F, walls=("#a89a80", "#b9ab90", "#9c8f78", "#c2b08c") if where not in ("arid", "caucasus") else ("#c9a877", "#b98d68"), trim=("#b9ab90", "#a89a80"), roof=("#5c4a42", "#4b4e54", "#8e5238"), cornice=(.2, .3), eaves=.2)
        if soft:
            return look("palace", p, where, area, seed, cc, lat)
        return Look("castle", crown=True, arch=2, tower="corner", cap=pick("flat", "flat", "cone") if where in ("france", "germany", "east_europe") else "flat", cross="none", cock=True), f
    from . import forecourt
    f = {"lighthouse": replace(fa.FAMILIES["civic"], walls=("#f1efe8", "#f4f2ec"), skin=fa.STUCCO, trim=("#f3f1ea", "#e6dfce"), sash=("#4a4640",), accent=("#c4c9c8", "#8f9a96", "#dcdcd6", "#4a5a54") if where in ("iberia", "italy", "greece", "latin", "france") else ("#9c2f26", "#2f4a3a", "#22262a"), roof=("#a4603f",) if where in ("iberia", "italy", "greece", "latin", "france") else ("#8e3527", "#4b4e54"), roof_skin=fa.TILE, cornice=(.25, .35), wall=fa.PUNCHED),
         "canopy": replace(fa.FAMILIES["shed"], trim=("#8b857a", "#7b756b", "#978f82") if where in ("italy", "iberia", "greece", "balkans", "france", "levant") else ("#dcdcd8", "#c9cbc8", "#e6e4de")),  # (old concrete there, not white plastic)
         "filling station": replace(fa.FAMILIES["shed"], trim=("#eceae4", "#e4e3de"), accent=(forecourt.brand(p.get("fuel"), seed)[0],)), "platform": replace(F, trim=("#d3c9b5", "#c4bcab")),
         "embankment": embank.stone(where, F, p) if not p.get("stone") else replace(embank.stone(where, F), walls=(p["stone"],), **(dict(skin=fa.ASHLAR, trim=(p["stone"],)) if p.get("dressed") else dict(skin=fa.RUBBLE))),
         "sea wall": replace(F, walls=("#b3aea2",), skin=fa.CONCRETE, trim=("#c4bfb3",)),
         "terrace wall": replace(F, walls=("#8f8778", "#857c6c", "#988f7a"), skin=fa.DRYSTONE, trim=("#8a8578", "#7d786c"), accent=(p.get("earth") or "#6f6a50",)),
         "garden wall": fences.look(p, where, F),
         "steps": replace(F, walls=("#cfc6b4", "#c9bfac"), skin=fa.STUCCO, roof=("#d2c9b8", "#cbc1af")) if p.get("wide", 0) > 18 and where in ("italy", "iberia", "france", "greece", "levant", "latin") else  # before a great front, of its own pale stone
         replace(F, walls=(p["stone"],), skin=fa.ASHLAR, trim=(p["stone"],), roof=(p["stone"],)) if p.get("stone") else
         replace(F, walls=("#dedad0", "#e6e3da"), skin=fa.STUCCO, roof=("#cfccc4", "#c4c1b8")) if where in ("cyclades", "greece") else
         replace(embank.stone(where, F), roof=("#a89f90", "#9d9587", "#b0a899") if where in ("italy", "france", "iberia", "levant") else ("#8f8c85", "#989590", "#858279")),
         "windmill": replace(F, walls=("#efeadd", "#8a4a38", "#e4dccb"), skin=fa.STUCCO, trim=("#efeadd",), roof=("#4a4038",), accent=("#3b2a20",)),
         "greenhouse": replace(fa.FAMILIES["shed"], trim=("#e6e8e6",)),
         "chimney": replace(F, walls=("#8a4a38", "#9b5743", "#a86a52"), skin=fa.BRICK, trim=("#cfc9bb",)),
         "tank": replace(fa.FAMILIES["shed"], walls=("#d9dad6", "#c9cbc8", "#e2e2dc"), trim=("#c9cbc8", "#d9dad6")), "silo": replace(fa.FAMILIES["shed"], walls=("#c9c6bd", "#b9b5aa", "#a4a8ab"), skin=fa.CONCRETE, trim=("#a4a8ab",)),
         "water tower": replace(F, walls=("#b3aea5", "#c9c3b6", "#a86a52"), skin=fa.CONCRETE, trim=("#d9dad6",), accent=("#7fa592",)), "yurt": replace(F, walls=("#eee9dc",), skin=fa.STUCCO, trim=("#eee9dc",), roof=("#e4ddcc",)),
         "cooling tower": replace(F, walls=("#c2bfb7",), skin=fa.CONCRETE, trim=("#c2bfb7",)), "stadium": replace(fa.FAMILIES["shed"], walls=("#c9c6bd", "#d9d6cc"), skin=fa.CONCRETE, trim=("#dadcda",)),
         "torii": replace(F, walls=("#b5402a", "#bb4a2e"), skin=fa.STUCCO, trim=("#e9e4d6",)) if p.get("red") else replace(F, walls=("#a5a298", "#98958c", "#b0aca0"), skin=fa.STUCCO, trim=("#ddd6c2",)) if seed % 5 < 3 else
         replace(F, walls=("#7a6249", "#8a735a"), skin=fa.STUCCO, trim=("#ddd6c2",)),
         "paifang": replace(F, walls=("#a62a1e", "#9c2a20", "#b03324"), skin=fa.STUCCO, trim=("#cfcac0", "#c4bfb4"), accent=("#1f6f78", "#22607a", "#2a7a5e"), roof=("#2c7a55", "#2f8060", "#c08a2c") if seed % 3 else ("#c08a2c",), roof_skin=fa.TILE),
         "sculpture": replace(F, walls=("#a9a69e",), skin=fa.CONCRETE, trim=(("#b32a1e", "#23457e", "#e2dfd6"), ("#7b4128", "#6f3a25"), ("#b32a1e", "#c8541f", "#1f2022"), ("#d9d8d4", "#c3a02c", "#1f2022"), ("#4b4335", "#3d372c"))[seed % 5]),
         "statue": replace(F, walls=("#c9c1b0",), skin=fa.ASHLAR, trim=("#d6cebd", "#cfc6b2", "#dcd5c6")) if p.get("company", 0) > 2 or p.get("marble") else replace(F, walls=("#b9b2a2", "#a59d90", "#c4bcab", "#8f8a82"), skin=fa.ASHLAR, trim=("#cfc6b2", "#d8d0be", "#5f7a6a") if where in ("italy", "iberia", "france", "greece") else ("#5f7a6a", "#4a5a50", "#3d372c", "#4b4335")), "fountain": replace(F, trim=("#cdc4b2", "#bdb5a5", "#d8d0be")), "observation": replace(F, skin=fa.CONCRETE)}.get(what)
    if p.get("fitted"):  # the walls of a castle in Japan
        f = replace(F, name=eastern.GREAT, walls=("#8f8b81",), skin=fa.RUBBLE, trim=("#97938a",), **({"accent": f.accent} if what == "terrace wall" else {}))
    if p.get("whitewashed"):
        f = replace(F, walls=("#e6e2d8", "#e0dbd0"), skin=fa.STUCCO, trim=("#8a857b",), accent=("#5a1f1b",))
    if f is None:  # bell towers, minarets, town walls, castle towers
        kin = "church" if what in ("bell tower", "wayside") else "mosque" if what == "minaret" else "castle"
        l, f = look(kin, {**p, "class": None}, where, 400, seed, cc, lat)
        if p.get("flaming"):
            return replace(l, what=what, cap="spire", arch=3, buttress=True, bells=2, clock=False, crown=False, cock=False, cross="none", known={"pierced": True}), replace(f, skin=fa.ASHLAR, trim=("#d2cab8", "#cbc2ae"))
        if what in ("city wall", "castle tower", "ward wall", "ward turret") and f.skin == fa.ASHLAR and where not in ("arid", "caucasus"):  # what goes round a town was built by the mile, of stones as they came
            f = replace(f, skin=fa.ASHLAR if p.get("battlements") == "brackets" else fa.RUBBLE, **({"walls": (p["stone"],)} if p.get("stone") else {}))
            if what.startswith("ward"):  # the wall of a castle on its crag is of the crag's stone, and as weathered: as pale as a new house it looked cut out of cardboard
                f = replace(f, walls=tuple(_dulled(c) for c in f.walls), trim=tuple(_dulled(c, .8) for c in f.trim), stain=1.0)
        return replace(l, what=what), f
    sail = where in ("greece", "iberia", "balkans")
    return Look(what, tower="round", arch=2, cross="latin" if what == "obelisk" and where == "italy" else "none", portico=sail), f


def _dulled(colour: str, by: float = .76) -> str:
    """A stone's colour after centuries out in the rain: darker, and grayer."""
    c = np.array([int(colour[i:i + 2], 16) for i in (1, 3, 5)], float)
    c = (.75 * c + .25 * c.mean()) * by
    return "#" + "".join(f"{round(v):02x}" for v in c)


GLAZED = {"AT": (15.6, 17.2, 47.4, 48.8, .25), "HU": (16.0, 23.0, 45.7, 48.6, .4), "CH": (7.3, 7.9, 47.3, 47.7, .4), "IT": (10.5, 12.5, 46.2, 47.1, .4)}  # country: west, east, south, north, figure
BURGUNDY = (3.6, 5.6, 46.5, 47.8, .4)


def glazed(look_: Look, f: fa.Family, p: dict, area: float, cc: str, lat: float, lon: float) -> fa.Family:
    """Where great Gothic churches wear coloured glazed tiles laid in figures: zigzags in Vienna, lozenges in Burgundy, Basel, Bolzano and
    Budapest. The figure goes with the roof's skin, as a fraction (facade.ts)."""
    box = BURGUNDY if cc == "FR" else GLAZED.get(cc)
    if box is None or look_.what != "church" or look_.arch != 3 or area < 900 or not (box[0] < lon < box[1] and box[2] < lat < box[3]):
        return f
    return replace(f, roof=("#4b4e54",), roof_skin=fa.SLATE + box[4])


LATER = (36.529, 42.881, 37.984, 37.177, 37.765, 36.720, 41.653, 40.416)  # where Spain's cathedrals of the Renaissance and after stand, by latitude: Cádiz, Santiago, Murcia, Granada, Jaén, Málaga, Valladolid and Zaragoza, Madrid


GREAT = {"germany", "low", "east_europe", "alps", "france", "balkans"}


# What stood in the City before the fire of 1666 and stands yet; everything else there Wren and his pupils built anew, of white stone with round-headed windows
SPARED = re.compile(r"bartholomew|helen|olave|temple|ethelburga|\bgiles|undershaft|katharine cree|catherine cree|sepulchre|by.the.tower|etheldreda|vincula|cathedral|dutch|alban|alphage|dunstan.in.the.west|botolph.without|city temple", re.I)
GEORGIAN = re.compile(r"martin.in.the.fields|\bjames.{0,12}piccadilly|mary.le.strand|clement danes|george.{0,14}(hanover|bloomsbury|in.the.east)|spitalfields|paul.{0,14}covent garden|anne.{0,8}limehouse|alfege|john.{0,8}(smith square|waterloo)|giles.in.the.fields|marylebone parish|all souls", re.I)


COVENT = lambda lat, lon: 51.5110 < lat < 51.5120 and -.1248 < lon < -.1228  # Inigo Jones's barn in Covent Garden: a deep portico and no tower


def georgian(name: str, lat: float, lon: float | None) -> bool:
    """Is it one of London's churches by Wren, Hawksmoor, Gibbs and theirs? They had all been given pointed windows and battlements."""
    if lon is None or not (51.46 < lat < 51.56 and -.22 < lon < .02):
        return False
    return 51.5088 < lat < 51.5185 and -.1125 < lon < -.0730 and not SPARED.search(name) or bool(GEORGIAN.search(name)) or COVENT(lat, lon)


def _church(name, p, where, area, r, pick, F, cc, lat, lon=None):
    """Region by region: walls, roofs, where the tower stands and what it wears."""
    u = float(r.random())
    big = area > 1100 or p.get("class") in ("cathedral", "basilica")
    latin = cc in ("UA", "BY") and (lon or 30.0) < 25.6 and not re.search(r"правосл|orthodox", name, re.I)  # Lviv, Ternopil, Hrodna were Poland's and Austria's: baroque towers under green copper, no golden tents
    orth = bool(ORTHODOX.search(name)) and not latin
    f = F
    L = Look("church")
    if where == "pueblo":
        if big and not PLAIN.search(name) and re.search(r"cathedral|basilica", name + str(p.get("class")), re.I):  # the bishop brought masons from France
            f = replace(F, walls=("#c9ac7c", "#c2a272"), trim=("#d3bd93",), roof=("#5c5a52",), roof_skin=fa.SEAM)
            return Look("church", tower="twin", cap="flat", slim=1.0, stem=1.0, pitch=.7, arch=2, rose=True, aisles=True, bells=2, glass=.24), f
        f = replace(F, walls=("#b98f68", "#ad8059", "#c49c74", "#b98a62", "#c9a27c"), skin=fa.STUCCO, trim=("#e9e2d2",), roof=("#a8957c", "#9c8b74"), roof_skin=fa.FELT, sash=("#5b4030",), accent=("#4f8a94",), cornice=(0, .1), eaves=0)
        plain = bool(PLAIN.search(name))
        return Look("church", cap="mud", tower="" if plain or area < 170 else "twin" if u < .6 else "front", cote=not plain, cross="latin"), f
    if ARMENIAN.search(name) and (where == "caucasus" or re.search(r"armen", name, re.I)) or where == "caucasus" and not orth and not PLAIN.search(name) and cc in ("GE", "AM", ""):
        f = replace(F, walls=("#c9a877", "#c2a27e", "#cdb48a", "#b98d68"), trim=("#d6c096", "#cdb48a"), roof=("#7d7f80", "#8a7f70", "#6f7577"), roof_skin=fa.SEAM if big else fa.SLATE, accent=("#c79a35",) if p.get("class") == "cathedral" and big else ("#7d7f80", "#8a7f70"), cornice=(.35, .5), eaves=.25)
        return Look("church", tower=None, dome="cone", pitch=.72, tall=1.0, glass=.16, high=.42, arcade=True, plinth=True, cross="latin", sheet=True, lantern=False, cote=False), f
    if orth and where not in ("greece", "balkans") or cc in ("RU", "BY", "UA", "KZ", "KG") and not PLAIN.search(name) and not latin:
        f = replace(F, walls=("#efece4", "#e9d9a8", "#cfdbe0", "#e8cfc0", "#d8b48a"), skin=fa.STUCCO, trim=("#f3f0e8",), roof=("#5f7a6a", "#6f7577", "#7d4634"), roof_skin=fa.SEAM, accent=("#c79a35", "#2f5f8a", "#3f7a5a", "#c79a35"), cornice=(.4, .6), eaves=.2)
        return Look("church", dome="onion", tower="front" if area > 180 else None, cap="broach" if u < .45 else "onion", slim=2.4, stem=.8, pitch=.55, tall=1.05, strips=True, cross="orthodox", sheet=True, cote=False, glass=.24, hood=True), f
    if where == "alps" or where == "germany" and lat < 49.4 or cc in ("AT", "SI", "CH", "LI"):
        baroque, rubble = u < .42 and cc != "CH", where == "alps" and u > .55 or u > .8  # high up they are often bare grey fieldstone
        if big and p.get("facade_material") in ("stone", "sandstone", "limestone") and "Salzburg" not in name:  # Vienna's St Stephen, Bern's minster: the masons' own, not the plasterers'
            f = replace(F, walls=("#b3a480", "#a89c80", "#b8ab8c"), skin=fa.ASHLAR, trim=("#b9ab88", "#c0b392"), roof=("#5a564c", "#54504c"), roof_skin=fa.SLATE, accent=("#8f8468",), cornice=(.25, .35), eaves=.2)
            return Look("church", cap="needle", slim=4.4, tower="front", pitch=1.35, arch=3, buttress=True, bells=2, tall=1.1, high=.58, glass=.26, aisles=True), f
        f = replace(F, walls=("#b3aea3", "#a8a49a", "#bdb7aa", "#a39d91") if rubble else ("#efebe0", "#ece5d3", "#f1eee6", "#e6d9b8"), skin=fa.RUBBLE if rubble else fa.STUCCO, trim=("#ddd3bd", "#e6dcc6"), roof=("#4a4541", "#3f3d3c", "#54504c"), roof_skin=fa.SLATE, accent=("#4f6a58", "#5a4a3c", "#6b8a78"), cornice=(.25, .35), eaves=.45)
        return Look("church", cap="baroque" if baroque else "needle", slim=2.2 if baroque else 4.4, stem=1.6 if baroque else 1.0, tower="front" if u < .6 else "beside", pitch=1.15, arch=2 if baroque else 3 if u > .7 else 2, buttress=not baroque and u > .7, bells=1 if baroque else 2, clock=True, sheet=baroque, tall=.95, quoins=baroque and u < .2, high=.52, glass=.26), f
    if where in ("germany", "east_europe", "low"):
        brick = where == "low" and not (cc in ("BE", "LU") and area > 500 and (lon or 4) > 3.5) or where != "low" and lat > 52.5 and u < .7  # (Brabant and the Meuse built their great churches of pale sandstone: Brussels, Antwerp, Ghent; Flanders by the sea and Holland of brick)
        cath = where == "east_europe" and (u < .55 or latin)
        dutch = brick and cc == "NL"  # gray-brown clay, sandstone from Bentheim on top of it, slate and lead: neither red walls nor green copper (Delft)
        f = replace(F, walls=("#9f7f69", "#987862", "#a68772") if dutch else ("#8d4a38", "#9b5743", "#7d4436") if brick else ("#e9dcb8", "#efe6d0", "#e6c9a0", "#ece8dd") if cath else ("#c2b69f", "#b5a78c", "#cbbfa6"), skin=fa.BRICK if brick else fa.STUCCO if cath else fa.ASHLAR, trim=("#e4dccb", "#d8cdb6"), roof=("#8e5238", "#7d4634") if (tiled := u < .5 and not (dutch and big)) else ("#4b4e54", "#55585c"), roof_skin=fa.TILE if tiled else fa.SLATE,
                    accent=("#6a6e73", "#5f6368", "#73777b") if where == "low" else ("#6f9a86", "#5f8a76", "#4b4e54"))
        return Look("church", cap="baroque" if cath else pick("broach", "needle", "spire") if not brick else pick("broach", "spire"), slim=2.3 if cath else 3.4, stem=1.3, tower="twin" if big and u < .5 else "front", pitch=1.35, arch=2 if cath else 3, buttress=not cath, strips=cath, clock=True, sheet=cath or u > .6, aisles=big, rose=big and not cath, tall=1.1, order=cath and big, high=.58, spot=(lat, lon, cc), dark=dutch), f
    if where == "france":
        f = replace(F, walls=("#d6c9ad", "#cbbd9f", "#c2b08c"), trim=("#ddd1b8", "#d2c4a6"), roof=("#5b5f66", "#4b4e54") if lat > 46 else ("#a4603f", "#b0704c"), roof_skin=fa.SLATE if lat > 46 else fa.TILE)
        return Look("church", cap="flat" if big and u < .5 else "broach" if lat > 46 else "pyramid", slim=2.6 if lat > 46 else .8, stem=1.2, tower="twin" if big else pick("front", "beside", "back"), pitch=1.25 if lat > 46 else .55, arch=3 if big or u > .5 else 2, buttress=True, pins=big, aisles=big, rose=big or u > .7, bells=2, crown=False, cock=True, tall=1.15 if big else 1.0, hood=True), f
    if where == "britain" and georgian(name, lat, lon):
        f = replace(F, walls=("#c9c4b6", "#cfcabd", "#c1bbac"), skin=fa.ASHLAR, trim=("#d9d5c9",), roof=("#6f767a", "#62686c"), roof_skin=fa.SEAM, accent=("#7d8488",), cornice=(.35, .5), eaves=.3)
        # what Wren set on his towers is no two alike: storeys that shrink towards the top (St Bride's, Bow), a needle on an open stage, a lead dome with its lantern
        cap = "stages" if re.search(r"bride|le.bow|vedast|christ church|bloomsbury", name, re.I) else "steeple" if GEORGIAN.search(name) or u < .4 else "stages" if u < .74 else "baroque" if u < .9 else "flat"
        return Look("church", cap=cap, slim=2.6 if cap in ("baroque", "flat") else 4.0, pins=cap == "flat", crown=cap == "flat", stem=1.0, tower=None if COVENT(lat, lon) else "front", pitch=.5, arch=2, order=True, columns="doric" if COVENT(lat, lon) else "corinthian", portico=COVENT(lat, lon) or bool(re.search(r"martin.in|george|covent garden|john.{0,8}waterloo|marylebone", name, re.I)), clock=u < .6, high=.5, glass=.3, tall=.95, bells=1, quoins=True, cote=False), f
    if where in ("britain", "australia") or cc in ("NZ", "IE"):
        f = replace(F, walls=("#a89a80", "#b5a78c", "#9c917c", "#8f8878", "#c2b08c") if where == "britain" else ("#c9a877", "#a4624b", "#b9ab90"), trim=("#cbbfa6", "#d8cdb6"), roof=("#4b4e54", "#55585c", "#5c4a42"), roof_skin=fa.SLATE)
        return Look("church", cap="flat" if u < .62 else "broach", crown=True, pins=u < .4, slim=2.9, stem=.95, tower="front" if area > 200 else "", side=True, pitch=1.15, arch=3, buttress=True, clock=u < .6, aisles=True, tall=.9, bells=2, hood=False, old=where == "britain"), f
    if where == "north":
        wood = area < 420 and u < .72 or cc in ("NO", "FO", "IS") and area < 700
        if area > 2300 and cc in ("SE", "DK", "FI", "NO"):  # the cathedrals of the Baltic are of red brick (Uppsala, Roskilde, Turku), those of the west of gray stone
            stone = cc == "NO" or cc == "SE" and lat < 58.5
            f = replace(F, walls=("#a39b8b", "#aaa292") if stone else ("#93493a", "#9b5341", "#8a4335"), skin=fa.ASHLAR if stone else fa.BRICK, trim=("#cfc6b2", "#d8cdb6"), roof=("#5f8a76", "#6f9a86", "#4b4e54"), roof_skin=fa.SEAM, accent=("#6f9a86",), cornice=(.2, .3), eaves=.2)
            return Look("church", cap="broach", slim=3.4, stem=1.1, tower="twin", pitch=1.3, arch=3, buttress=True, aisles=True, rose=True, sheet=True, tall=1.1, bells=2, high=.58, clock=True), f
        f = replace(F, walls=("#f1efe8", "#f3f1ea", "#8e3527", "#e6cf8f") if wood else ("#efebe0", "#e6dcc6", "#8d4a38"), skin=fa.DECK if wood else fa.STUCCO, trim=("#f4f2ea",), sash=("#f4f2ea",), roof=("#3f4145", "#4b4d52", "#5c4a42"), roof_skin=fa.SLATE, accent=("#6f9a86", "#3f4145"), cornice=(.12, .25), eaves=.3)
        return Look("church", cap="broach", slim=3.1, stem=1.0, tower="front", pitch=1.3, arch=2 if u < .6 else 3, white=wood, sheet=not wood, high=.5, glass=.3, tall=.85, stone=False, cock=not wood, clock=not wood), f
    # a parish church there has a small plain dome or none: the great ones, with columns round the drum, are few, and people know them
    v = u * 7.31 % 1
    over = "dome" if area > 4000 or big and v < .35 else "low" if big and v < .55 else ""
    if where == "italy" and (area > 4000 or p.get("facade_material") in ("stone", "marble", "travertine", "limestone")):
        # the walls of the great ones have kept their warm crust, the columns before them stand in the rain and are pale
        f = replace(F, walls=("#bba389", "#bfa88f", "#b69e85") if area > 4000 else ("#d0c0ac", "#d3c4b1", "#cbbba6"), skin=fa.ASHLAR, trim=("#d6cfc4", "#d2cbc0"), roof=("#a4603f", "#9a5a3c"), roof_skin=fa.TILE, accent=("#c3c4be", "#c9c9c2"), cornice=(.4, .6), eaves=.4)
        return Look("church", cap="pyramid", slim=.75, stem=2.1, tower="beside", bells=2, open=True, pitch=.5, order=True, dome=over, sheet=True, ribs=True, glass=.22, high=.36, tall=1.15, quoins=False, aisles=big, grand=area > 4000, statues=area > 4000), f
    if where == "italy" and lon is not None and 43.7 < lat < 44.55 and 7.5 < lon < 10.05:  # the Ligurian coast: plaster in cream, straw and pale rose, a bell tower at the side under a little dome of stone (Vernazza's had been dark red brick under a tin cone)
        f = replace(F, walls=("#e4d3ad", "#e0c896", "#dcbfa0", "#e8dcc0", "#d9b58f"), skin=fa.STUCCO, trim=("#ece4d2", "#e6dcc6"), roof=("#a4603f", "#b0704c", "#8d8a83"), roof_skin=fa.TILE, accent=("#b9b3a4", "#a8a294"), cornice=(.4, .6), eaves=.4)
        return Look("church", cap="dome", slim=1.0, stem=2.0, tower="beside", bells=1, open=True, pitch=.45, order=u > .45, hood=True, dome="low" if big and v < .4 else "", sheet=True, ribs=False, glass=.2, high=.36, tall=1.15, quoins=False, aisles=big), f
    if where == "italy":
        # brick is the stone of the Po plain and of Siena; Rome and all the south have plaster and pale stone, and put a new front with pilasters on every church after 1580
        brick = u < (.5 if lat > 44.1 else .32 if lat > 42.95 else .05)
        late = not brick and lat < 42.95
        south = late and lat < 41.3 and v < .5
        walls = ("#a86a4c", "#b0785a") if brick else ("#d8c39a", "#d3bb8f", "#dccaa6") if south else ("#d9ccb6", "#dfd1ba", "#d8c5a6", "#d3c5ae") if late else ("#d9b98a", "#dcc39a", "#e3d0a8", "#cfa67a", "#c9b28e")
        f = replace(F, walls=walls, skin=fa.BRICK if brick else fa.ASHLAR if south else fa.STUCCO, trim=("#e6dcc6", "#e0d3b8") if not late else ("#dbd0bc", "#d6cab4"), roof=("#a4603f", "#b0704c", "#9a5a3c"), roof_skin=fa.TILE, accent=("#8d979b", "#99a2a4"), cornice=(.4, .6), eaves=.4)
        if TWINS.search(name):
            return Look("church", cap="dome", slim=1.05, stem=1.5, tower="twin", side=True, open=True, pitch=.5, order=True, hood=True, tiers=True, dome="dome", sheet=True, ribs=True, glass=.22, high=.36, tall=1.15, aisles=big, grand=area > 4000), f
        order = late or u >= .62 or u < .4 and not brick
        return Look("church", cap="pyramid", slim=.75, stem=2.1, tower="beside" if u < .7 else "back", bells=2 if u < .6 else 3, open=True, pitch=.5, order=order, corbels=not order, rose=not late and u >= .5, dome=over or ("dome" if late and area > 650 and v < .6 else ""), sheet=True, ribs=True, glass=.22, high=.36, tall=1.15, quoins=False, aisles=big, grand=area > 4000, statues=area > 4000), f
    if cc == "ES" and area > 2500 and (p.get("class") == "cathedral" or re.search(r"catedral|\bseu\b|\bseo\b", name, re.I)) and not any(abs(lat - y) < .01 for y in LATER):  # nearly all of Spain's were built between 1220 and 1550: buttresses, spikes, roofs one can walk on
        f = replace(F, walls=("#c9b793", "#c4b08a", "#cdbd9c"), skin=fa.ASHLAR, trim=("#d3c4a2", "#cdbd9b"), roof=("#a08c6c", "#a8623f"), roof_skin=fa.TILE, accent=("#8d979b",), cornice=(.25, .35), eaves=.1)
        return Look("church", cap="stages" if lat < 38 else "broach" if lat > 41.9 and lat < 43 else "flat", slim=2.4, stem=1.2, tower="twin", pitch=.4, arch=3, buttress=True, pins=True, crown=False, bells=2, open=True, sheet=False, glass=.26, high=.5, tall=1.1, aisles=True, rose=True, clock=False), f
    if where in ("iberia", "latin") or where == "us_west" and u < .45 and not PLAIN.search(name):
        twin = big or where == "latin" and area > 520
        if cc == "BR" or cc == "PT" and lat > 39.5 and u < .8:  # the Portuguese way, at home in the granite country and overseas: walls limed white between corners and cornices of gray or brown stone, a curved gable, bell towers with little round caps, and no dome
            f = replace(F, walls=("#f0ede4", "#f4f1ea", "#ebe7da"), skin=fa.STUCCO, trim=("#94897a", "#8b8478", "#a3947f"), roof=("#a8623f", "#9a5a3c", "#8f5a44"), roof_skin=fa.TILE, accent=("#e9e5da", "#d8d2c4"), cornice=(.35, .5), eaves=.3)
            two = area > 420 and u * 5.3 % 1 < .7
            return Look("church", cap="dome", slim=.8, stem=.8, tower="twin" if two else "beside" if area > 130 else "", side=True, open=True, pitch=.55, shaped=not two, order=two, strips=True, quoins=True, glass=.2, high=.3, tall=1.05, old=False), f
        stone, caps = _colonial(cc, lat, lon or 0.0) if where == "latin" else ((), ("#a8623f", "#9a5a3c", "#c9b893", "#8d979b") if not (38 < lat < 40.6 and (lon or -9) > -1.4) else ("#4f7f9f", "#456f94"))  # (Valencia's are of blue glazed tiles)
        if stone:  # towers that have come through earthquakes: broad, no higher than they must be, and vaulted in the stone of the walls
            f = replace(F, walls=stone, skin=fa.ASHLAR, trim=(stone[0], stone[-1]), roof=("#a8623f", "#9a5a3c", "#8f5a44"), roof_skin=fa.TILE, accent=caps, cornice=(.35, .5), eaves=.35)
            return Look("church", cap="dome", slim=.8, stem=.62, tower="twin" if twin else "beside" if area > 170 else "", side=True, open=True, pitch=.5, shaped=not twin, order=twin, dome="low" if area > 700 else "", ribs=False, sheet=False, glass=.14, high=.24, tall=1.0, old=True, quoins=False), f
        f = replace(F, walls=("#e9dcc0", "#e2c99a", "#efe9dc", "#d9b98a", "#e6cfae") if where != "iberia" or u < .5 else ("#cdb48a", "#c9b28e", "#c2a27e"), skin=fa.STUCCO if where != "iberia" or u < .5 else fa.ASHLAR, trim=("#efe6d2", "#dccba8"), roof=("#a8623f", "#b0704c", "#9a5a3c"), roof_skin=fa.TILE, accent=caps, cornice=(.35, .5), eaves=.35)
        return Look("church", cap="dome" if u < .7 else "pyramid", slim=1.05 if u < .7 else .8, stem=1.2 if twin else 1.4, tower="twin" if twin else "beside" if area > 170 else "", side=True, open=True, pitch=.5, shaped=not twin, order=twin, dome="dome" if area > 700 else "", ribs=True, sheet=True, glass=.2, high=.3, tall=1.05, old=where == "iberia", quoins=not twin and u < .4), f
    if where in ("greece", "balkans"):
        if where == "balkans" and cc in ("HR", "SI", "AL") and not orth:
            f = replace(F, walls=("#d8cdb6", "#cbbd9f", "#e6dcc6"), roof=("#a4603f",), roof_skin=fa.TILE)
            return Look("church", cap="pyramid", slim=1.0, stem=1.9, tower="beside", bells=2, open=True, pitch=.55, corbels=True, glass=.2, high=.34, rose=u > .5), f
        if p.get("cloister"):  # a monastery's own, on the mainland: courses of stone with brick between, eight-sided domes of brick under tiles, and the bells hang elsewhere
            f = replace(F, walls=("#a8977f", "#a1907b", "#b09e86"), skin=fa.RUBBLE, trim=("#8f6f5c", "#97755f"), roof=("#a4603f", "#b0704c"), roof_skin=fa.TILE, accent=("#8f6f5c", "#97755f"), cornice=(.2, .3), eaves=.3)
            return Look("church", tower="", cote=False, dome="tiled", pitch=.42, glass=.16, high=.32, cross="latin", lantern=False, old=True, corbels=True, bells=0), f
        isle = cc == "GR" and lat < 37.7 and u < .4 and area < 260  # (white with a blue dome is the southern islands' way: no monastery of Thessaly wears it)
        f = replace(F, walls=("#f3f2ee", "#f1eee6") if isle else ("#e6d3ae", "#d9b98a", "#c98f6b", "#e4d8bf"), skin=fa.STUCCO, trim=("#efe6d2",), roof=("#f1efe8",) if isle else ("#a4603f", "#b0704c"), roof_skin=fa.STUCCO if isle else fa.TILE, accent=("#2f6f9f",) if isle else ("#a4603f", "#a8623f"), cornice=(.2, .3), eaves=.2)
        return Look("church", tower="beside" if area > 260 else "", cap="dome", slim=1.0, stem=.6, dome="low" if area < 120 else "dome", pitch=.42, sheet=True, glass=.18, high=.34, cross="latin", open=True, lantern=False, old=True, shaped=False, bells=1), f
    if where in ("us_east", "us_west", "mountain", "sf", "nyc"):
        # white boards are for a small church among fields and gardens; a large one, or one between a town's blocks, is of brick or stone (Savannah's Wesley Monumental)
        stone = big or area > 520 or p.get("town") and u < .8 or where in ("nyc", "sf") and u < .55
        if where == "us_east" and lat < 30.9 and (big or area > 900):  # along the Gulf and in Florida the French and the Spanish plastered their great churches white: New Orleans, Mobile, Galveston, St Augustine
            f = replace(F, walls=("#e6e0d0", "#ece6d8", "#ddd6c6"), skin=fa.STUCCO, trim=("#d3ccbb", "#f1ede2"), roof=("#4b4e54", "#55585c"), roof_skin=fa.SLATE, accent=("#4b4e54",), cornice=(.35, .5), eaves=.3)
            return Look("church", cap="broach", slim=3.2, stem=1.0, tower="twin" if u < .5 else "front", pitch=.9, arch=2, strips=True, order=True, clock=True, tall=1.0, bells=2, hood=True, high=.5, glass=.28), f
        if stone:
            brick = u * 7.31 % 1 < (.45 if big else .7) and not (area > 2800 or area > 1500 and p.get("class") == "cathedral")  # (those that took a generation to build are of marble, granite or limestone: St. Patrick's in New York)
            f = replace(F, walls=("#8a4a38", "#a0705a", "#94664c") if brick else ("#a89a80", "#9c8f78", "#b9ab90"), skin=fa.BRICK if brick else fa.ASHLAR, trim=("#d8cdb6", "#cbbfa6"), roof=("#4b4e54", "#55585c"), roof_skin=fa.SLATE)
            return Look("church", cap="flat" if u < .22 else "spire" if u < .5 else "broach", crown=True, slim=3.0, stem=1.1, tower="twin" if big and u > .62 else "beside" if u < .5 else "front", pitch=1.25, arch=3, buttress=True, pins=big, rose=True, aisles=big, tall=.95, bells=2, hood=True, old=False), f
        if where == "mountain" and area < 260:
            f = replace(F, walls=("#6b4a30", "#7a5637", "#f1efe8"), skin=fa.DECK, trim=("#efeade", "#5f4530"), roof=("#5a4a3c", "#46423e", "#54604e"), roof_skin=fa.SEAM, cornice=(.1, .2), eaves=.4)
            return Look("church", cap="broach", slim=1.6, stem=.3, tower="", pitch=1.2, arch=3 if u < .5 else 2, stone=False, high=.45, old=False, tall=.8), f
        f = replace(F, walls=("#f1efe8", "#efece2", "#f4f2ea") if u < .7 else ("#8a4a38", "#9b5743"), skin=fa.CLAPBOARD if u < .7 else fa.BRICK, trim=("#f4f2ea",), sash=("#f4f2ea",), roof=("#4b4e54", "#57534f", "#5f5b56"), roof_skin=fa.SLATE, cornice=(.3, .45), eaves=.3)
        return Look("church", cap="steeple", slim=4.2, stem=.35, tower="front", pitch=.72, arch=2, white=True, portico=area > 330 and u < .55, clock=area > 300, high=.52, glass=.36, tall=.85, stone=False, old=False, cock=u < .5), f
    f = replace(F, walls=("#efe9dc", "#e6d3ae", "#e3c9a0", "#d9d2c4"), skin=fa.STUCCO, trim=("#f1ebdd",), roof=("#a4522f", "#8e3527", "#77797b"), roof_skin=fa.TILE if u < .6 else fa.SEAM, cornice=(.25, .4))
    return Look("church", cap="broach" if u < .6 else "pyramid", slim=2.2 if u < .6 else .9, stem=.9, tower="front", pitch=.8, arch=3 if u < .4 else 2, tall=.9, old=False, glass=.3), f


def lift(jobs) -> None:
    """The figures the map puts on the roof of a square's arm stand on its rail: below, one sees all of them, not heads over a parapet."""
    top = {(round(x, 2), round(z, 2)): (y := j.ground + (j.height or 0)) + float(np.clip(.045 * (y - j.ground), .9, 1.9)) for j in jobs if j.tags.get("arm") for x, z in j.tags.get("saints") or ()}
    for j in jobs if top else ():
        if j.tags.get("company") and (up := top.get((round(j.poly.centroid.x, 2), round(j.poly.centroid.y, 2)))):
            j.tags = {**j.tags, "lift": float(np.clip(up - j.ground - (j.tags.get("min_height") or 0), 0, 5))}


# ------------------------------------------------------------------------------------------------ building it

def build(j, M, rng):
    """Put the building in the mesh and return (top, measured, flat), or None if it is an ordinary one."""
    l = j.tags.get("look")
    if l is None:
        return None
    from . import churches, classical, forecourt, pueblo, towers
    if l.what == "filling station":
        return forecourt.filling_station(j, M, l, rng)
    if l.what == "commune":
        return communes.raise_one(j, M, l, rng)
    if l.what == "loggia":
        return loggia.raise_one(j, M, l, rng)
    if l.what == "triumphal arch":
        return arches.raise_arch(j, M, l, rng)
    if l.what == "paifang":
        return paifang.raise_gate(j, M, l, rng)
    if l.what == "torii":
        return gates.raise_torii(j, M, l, rng)
    if l.what == "steps":
        return stairs.flight(j, M, l, rng)
    if l.what == "embankment":
        return embank.raise_wall(j, M, l, rng)
    if l.what == "bridge":
        from . import spans
        return spans.raise_bridge(j, M, l, rng)
    if l.what == "sea wall":
        return quays.raise_wall(j, M, l, rng)
    if l.what == "terrace wall":
        return drywall.raise_wall(j, M, l, rng)
    if l.what == "garden wall":
        return fences.raise_wall(j, M, l, rng)
    if l.what == "tomb":
        return turbe.raise_one(j, M, l, rng)
    if l.what == "storied tower":
        return storied.raise_one(j, M, l, rng)
    if l.what == "church":
        if l.grand and j.tags.get("parts"):  # (what somebody drew of it storey by storey says more than a laser's points)
            return classical.raise_palace(replace(j, laser=None), M, l, rng)
        if l.cap == "mud":
            return pueblo.raise_mission(j, M, l, rng)
        return churches.raise_church(j, M, l, rng)
    if l.what == "rajput":
        return rajput.raise_palace(j, M, l, rng)
    if l.what in ("palace", "castle", "colonnade"):
        return classical.raise_palace(j, M, l, rng) if l.what != "castle" else towers.castle(j, M, l, rng)
    f = getattr(towers, l.what.replace(" ", "_"), None)
    return f(j, M, l, rng) if f else None
