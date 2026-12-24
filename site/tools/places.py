"""Bakes the place search of the website: every town, landmark, peak, park and island as small static JSON files.

    python site/tools/places.py fetch --out /tmp/places-raw          # reads Overture's name columns
    python site/tools/places.py bake  --raw /tmp/places-raw --out /home/user/site-data/places

The first takes about a quarter of an hour and downloads some 8 GB, the second three minutes and 5 GB of memory.

The first step reads only the columns that a search needs, row group by row group, and never a geometry. It keeps one
file per Overture file, so a stopped run goes on where it was. The second step needs no network.
"""

from __future__ import annotations

import argparse
import bisect
import heapq
import io
import json
import re
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from photocopy import net
from photocopy.sources import overture

SOURCES = {"division": "divisions", "infrastructure": "base", "land": "base", "land_use": "base", "water": "base", "building": "buildings", "place": "places"}


class _Far(io.RawIOBase):
    """A Parquet file on the bucket whose wanted ranges come in side by side; Arrow alone waits for each in turn."""

    def __init__(self, path: str, pool: ThreadPoolExecutor):
        self.f, self.pool, self.pos, self.got = overture._fs().open_input_file(path), pool, 0, {}
        self.size_, self.starts = self.f.size(), []

    def want(self, md, groups, columns):
        spans = []
        for g in groups:
            rg = md.row_group(g)
            for i in range(rg.num_columns):
                c = rg.column(i)
                if any(c.path_in_schema == w or c.path_in_schema.startswith(w + ".") for w in columns):
                    a = min(x for x in (c.dictionary_page_offset, c.data_page_offset) if x)
                    spans.append([a, a + c.total_compressed_size])
        out = []
        for a, b in sorted(spans):
            if out and a - out[-1][1] < 60_000:
                out[-1][1] = max(b, out[-1][1])
            else:
                out.append([a, b])
        self.got = dict(zip((a for a, _ in out), self.pool.map(lambda s: self.f.read_at(s[1] - s[0], s[0]), out)))
        self.starts = sorted(self.got)

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, at, whence=0):
        self.pos = at + (0 if whence == 0 else self.pos if whence == 1 else self.size_)
        return self.pos

    def read(self, n=-1):
        n = self.size_ - self.pos if n is None or n < 0 else n
        i = bisect.bisect_right(self.starts, self.pos) - 1
        if i >= 0:
            a, b = self.starts[i], self.got[self.starts[i]]
            if self.pos + n <= a + len(b):
                r = b[self.pos - a:self.pos - a + n]
                self.pos += len(r)
                return r
        r = self.f.read_at(n, self.pos)
        self.pos += len(r)
        return r


def _read(far: _Far, md, groups, columns):
    import pyarrow as pa
    import pyarrow.parquet as pq
    far.want(md, groups, columns)
    return pq.ParquetFile(pa.PythonFile(far, mode="r"), metadata=md, pre_buffer=False).read_row_groups(list(groups), columns=columns, use_threads=False)


def _nonnull(rg, at: dict, path: str) -> bool:
    if path not in at:
        return False
    s = rg.column(at[path]).statistics
    return s is None or s.null_count is None or s.null_count < rg.column(at[path]).num_values


def _slim(t, least: int):
    """names -> primary, a list of 'language=name' and the short and other names; rows with too few names go."""
    import pyarrow as pa
    rows = []
    n = t["names"].combine_chunks()
    prim, common, rules = n.field("primary"), n.field("common"), n.field("rules")
    off = common.offsets.to_numpy()
    count = off[1:] - off[:-1]
    wd = t["wikidata"].combine_chunks() if "wikidata" in t.column_names else None
    want = (count >= least) if wd is None else (count >= least) | wd.is_valid().to_numpy(zero_copy_only=False)
    want &= prim.is_valid().to_numpy(zero_copy_only=False)
    for i in want.nonzero()[0].tolist():
        c = common[i].as_py() or []
        r = [f"{x['variant']}:{x['language'] or ''}={x['value']}" for x in (rules[i].as_py() or []) if x["variant"] != "common" and x["value"] and not x["between"]]
        rows.append((i, prim[i].as_py(), [f"{k}={v}" for k, v in c if v], r, None if wd is None else wd[i].as_py()))
    if not rows:
        return None, None
    i, p, c, r, w = zip(*rows)
    s = pa.list_(pa.string())
    out = {"name": pa.array(p, pa.string()), "common": pa.array(c, s), "other": pa.array(r, s), "wikidata": pa.array(w, pa.string())}
    keep = pa.array(i, pa.int64())
    for k in ("subtype", "class"):
        out[k] = t[k].take(keep).combine_chunks().cast(pa.string())
    return out, keep


def _fetch_file(path: str, ty: str, out: Path, got: list, pool):
    import pyarrow as pa
    import pyarrow.parquet as pq
    done = out / f"{ty}-{path.rsplit('/', 1)[1].split('-')[1]}.parquet"
    if done.is_file():
        return
    for go in range(5):
        try:
            far = _Far(path, pool)
            md, tabs = pq.ParquetFile(far.f).metadata, []
            at = {md.schema.column(i).path: i for i in range(md.num_columns)}
            least = 5 if ty == "building" else 2  # the boxes of all buildings are 30 GB, so only the famous get theirs read
            some = [g for g in range(md.num_row_groups) if _nonnull(md.row_group(g), at, "wikidata") or _nonnull(md.row_group(g), at, "names.common.key_value.key")]
            cols = ["names", "subtype", "class"] + (["wikidata"] if "wikidata" in at else [])
            step = 64 if ty == "building" else 16  # many small ranges in flight, little in memory
            for k in range(0, len(some), step):
                part, hits, base = _read(far, md, some[k:k + step], cols), [], 0
                for g in some[k:k + step]:
                    n = md.row_group(g).num_rows
                    slim, keep = _slim(part.slice(base, n), least)
                    base += n
                    if slim is not None:
                        hits.append((g, slim, keep))
                if not hits:
                    continue
                box, base = _read(far, md, [g for g, *_ in hits], ["bbox"])["bbox"], 0
                for g, slim, keep in hits:
                    n = md.row_group(g).num_rows
                    b = box.slice(base, n).combine_chunks()
                    base += n
                    for c in ("xmin", "ymin", "xmax", "ymax"):
                        slim[c] = b.field(c).take(keep)
                    tabs.append(pa.table(slim))
            if tabs:
                pq.write_table(pa.concat_tables(tabs), done.with_suffix(".part"), compression="zstd")
                done.with_suffix(".part").rename(done)
            got.append(sum(len(t) for t in tabs))
            return
        except OSError as err:
            print(f"  {done.name}: {str(err)[:120]}; again", flush=True)
            time.sleep(2 ** go)
    raise SystemExit(f"could not read {path}")


# what of the places theme can be a thing to look at; the rest is shops and offices
SIGHTS = {"castle": "castle", "palace": "palace", "fort": "fortress", "monument": "monument", "museum": "museum", "historic_site": "historic place", "beach": "beach", "mountain": "mountain", "waterfall": "waterfall",
          "national_park": "national park", "bridge": "bridge", "lake": "lake", "cave": "cave", "botanical_garden": "garden", "zoo": "zoo", "aquarium": "aquarium", "nature_reserve": "nature reserve", "pier": "pier",
          "island": "island", "canyon": "canyon", "hot_spring": "hot spring", "lighthouse": "lighthouse", "tower": "tower", "memorial_site": "monument", "religious_landmark": "holy place", "pilgrimage_site": "holy place",
          "place_of_worship": "place of worship", "amusement_park": "amusement park", "plaza": "square", "town_square": "square", "landmark": "landmark", "stadium": "stadium", "park": "park", "land_feature": "landmark",
          "observatory": "observatory", "volcano": "volcano", "river": "river", "garden": "garden", "built_feature": "landmark", "geographic_entities": "landmark", "fountain": "fountain", "ruin": "ancient site",
          "archaeological_site": "ancient site", "stadium_arena": "stadium", "art_museum": "museum", "history_museum": "museum"}


# kinds that are a sight even when only one person has put them in, and how sure the data must be of them
SURE = {"castle": .9, "palace": .95, "fort": .9, "waterfall": .9, "cave": .9, "lighthouse": .9, "national_park": .95, "botanical_garden": .95, "museum": .98, "art_museum": .95, "history_museum": .98, "island": .8}


def _fetch_sights(path: str, out: Path, got: list, pool):
    """The places theme has no fame of its own, but people have put the famous in many times over: count that."""
    import pyarrow as pa
    import pyarrow.compute as pc
    import pyarrow.parquet as pq
    done = out / f"place-{path.rsplit('/', 1)[1].split('-')[1]}.parquet"
    if done.is_file():
        return
    want = pa.array(sorted(SIGHTS))
    for go in range(5):
        try:
            far = _Far(path, pool)
            md, tabs = pq.ParquetFile(far.f).metadata, []
            for k in range(0, md.num_row_groups, 32):
                t = _read(far, md, range(k, min(k + 32, md.num_row_groups)), ["names.primary", "taxonomy.primary", "confidence", "bbox.xmin", "bbox.ymin"])
                t = pa.table({"name": pc.struct_field(t["names"], "primary"), "class": pc.struct_field(t["taxonomy"], "primary"), "confidence": t["confidence"],
                              "lon": pc.struct_field(t["bbox"], "xmin"), "lat": pc.struct_field(t["bbox"], "ymin")})
                tabs.append(t.filter(pc.and_(pc.is_in(t["class"], value_set=want), pc.and_(pc.greater(t["confidence"], .4), t["name"].is_valid()))))
            pq.write_table(pa.concat_tables(tabs), done.with_suffix(".part"), compression="zstd")
            done.with_suffix(".part").rename(done)
            got.append(sum(len(t) for t in tabs))
            return
        except OSError as err:
            print(f"  {done.name}: {str(err)[:120]}; again", flush=True)
            time.sleep(2 ** go)
    raise SystemExit(f"could not read {path}")


# Natural Earth (public domain) knows how well known a cape, a peak or an airport is, and gives airports their codes
NATURAL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_{}.geojson"
NATURAL_KINDS = ("geography_regions_points", "geography_regions_elevation_points", "airports")


def fetch(out: Path, types: list[str], release: str | None):
    import pyarrow.fs as pafs
    import pyarrow.parquet as pq
    out.mkdir(parents=True, exist_ok=True)
    rel = release or overture.latest_release()
    (out / "release.txt").write_text(rel)
    for k in NATURAL_KINDS:
        if not (out / f"natural-{k}.json").is_file():
            (out / f"natural-{k}.json").write_bytes(net.get(NATURAL.format(k), cache=False))
    fs = overture._fs()
    for ty in types:
        t0 = time.time()
        files = [f.path for f in fs.get_file_info(pafs.FileSelector(f"{overture.BUCKET}/release/{rel}/theme={SOURCES[ty]}/type={ty}")) if f.path.endswith(".parquet")]
        if ty == "division":
            if not (out / "division.parquet").is_file():
                t = pq.ParquetFile(fs.open_input_file(files[0]), pre_buffer=True).read(
                    columns=["id", "names", "subtype", "class", "country", "region", "population", "wikidata", "hierarchies", "cartography", "geometry", "capital_of_divisions"])
                pq.write_table(t, out / "division.parquet", compression="zstd")
        else:
            got: list = []
            with ThreadPoolExecutor(96) as pool, ThreadPoolExecutor(6) as ex:
                list(ex.map(lambda p: _fetch_sights(p, out, got, pool) if ty == "place" else _fetch_file(p, ty, out, got, pool), files))
            print(f"  {ty}: {sum(got):,} named things kept", flush=True)
        print(f"{ty}: {time.time() - t0:.0f} s", flush=True)


# ---------------------------------------------------------------------------------------------------------------------
# Names

ASCII = {"ß": "ss", "ø": "o", "ł": "l", "đ": "d", "æ": "ae", "œ": "oe", "ı": "i", "ð": "d", "þ": "th", "ħ": "h", "ŋ": "n", "ə": "e", "ς": "σ",
         "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ة": "ه", "ى": "ي", "ی": "ي", "ک": "ك"}
GONE = {"'", "’", "‘", "`", "´", "·", "ـ", "ٰ", "\u200c", "\u200d", "\u200e", "\u200f", "\ufeff"}
SHORT = {"st": "saint", "ste": "sainte", "mt": "mount", "ft": "fort"}


class _Letters(dict):
    """Character -> what is left of it in a key. search.ts does the same, and the test compares the two."""

    def __missing__(self, o: int) -> str:
        c = chr(o)
        if c in ASCII:
            r = ASCII[c]
        elif c in GONE or 0x300 <= o <= 0x36F or 0x2B0 <= o <= 0x2FF or 0x64B <= o <= 0x65F:
            r = ""
        elif c == "." or unicodedata.category(c)[0] in "LNM":
            r = c
        else:
            r = " "
        self[o] = r
        return r


_letters = _Letters()


def norm(s: str) -> str:
    # composed letters fall apart first, so that أ loses its hamza as é loses its accent; NFC puts the rest together
    s = unicodedata.normalize("NFC", unicodedata.normalize("NFKD", s.lower()).translate(_letters))
    out = []
    for w in s.split():
        if "." in w:
            p = w.split(".")
            out += ["".join(p)] if max(map(len, p)) < 2 else p
        else:
            out.append(w)
    out = [w for w in out if w]
    return " ".join(SHORT.get(w, w) if i < len(out) - 1 else w for i, w in enumerate(out))


def latin(s: str) -> bool:
    return all(ord(c) < 0x250 or 0x1E00 <= ord(c) < 0x1F00 or not c.isalpha() for c in s)


MAJOR = {"en", "fr", "de", "es", "it", "pt", "nl", "ru", "uk", "pl", "tr", "ar", "fa", "he", "hi", "zh", "zh-Hans", "zh-Hant", "ja", "ja-Latn", "ja-Hira", "ko", "ko-Latn",
         "vi", "th", "id", "sv", "da", "no", "fi", "cs", "hu", "el", "ro"}
SOME = {"en", "de", "fr", "es", "it", "ru", "ar", "zh", "zh-Hans", "ja", "ja-Latn", "ko", "ko-Latn", "zh-Latn-pinyin"}

# words that say what a thing is: a name that starts with one is also found without it
LEAD = set("""mount mont monte monti mt lake lac lago lough loch isle ile isola isla ilha island the la le el il los las les lo cape cabo capo cap castello castle chateau castillo
castelo schloss burg palace palazzo palacio parque parc parco park national nationalpark museum musee museo basilica cathedral catedral cathedrale cattedrale church of de du des di del
della dei da do dos das saint sainte galleria galerie degli delle abbey abbaye temple piazza plaza place praia playa spiaggia plage beach river rio fort fortress gunung bukit pulau koh ko jebel jabal cerro pico pic piz volcan volcano
stadium stadio estadio stade university universita universidad universite airport aeroport bridge ponte puente pont tower torre tour city ciudad great grand big""".split())

PLAIN = set("""beach playground main street old new town square garden gardens memorial cemetery san santa santo st north south east west upper lower big little public community central
municipal school hill lodge club hotel house home hall centre center pool swimming football soccer baseball tennis basketball sports sport field fields court courts ground grounds gym recreation dog skate water
chapel mosque masjid temple mandir hindu baptist methodist catholic lutheran united first iglesia eglise kirche chiesa igreja parroquia capilla cementerio cimetiere friedhof cancha estadio deportivo polideportivo
plaza jardin garten giardino spielplatz parking view viewpoint sunset sunrise trail trailhead zoo aquarium monument monumento library my the and y e et und of in a""".split())

ABBR = """nyc=New York US;ny=New York US;new york city=New York US;big apple=New York US;sf=San Francisco US;san fran=San Francisco US;frisco=San Francisco US;la=Los Angeles US
;dc=Washington US;washington dc=Washington US;vegas=Las Vegas US;philly=Philadelphia US;nola=New Orleans US;atl=Atlanta US;chi town=Chicago US;slc=Salt Lake City US;pdx=Portland US
;okc=Oklahoma City US;kc=Kansas City US;stl=St. Louis US;abq=Albuquerque US;hk=Hong Kong HK;kl=Kuala Lumpur MY;cdmx=Mexico City MX;df=Mexico City MX;bkk=Bangkok TH;rio=Rio de Janeiro BR
;sp=São Paulo BR;ba=Buenos Aires AR;bsas=Buenos Aires AR;hcmc=Ho Chi Minh City VN;saigon=Ho Chi Minh City VN;jozi=Johannesburg ZA;joburg=Johannesburg ZA;jnb=Johannesburg ZA;cph=Copenhagen DK
;ams=Amsterdam NL;bcn=Barcelona ES;bombay=Mumbai IN;calcutta=Kolkata IN;madras=Chennai IN;bangalore=Bengaluru IN;peking=Beijing CN;canton=Guangzhou CN;constantinople=Istanbul TR
;leningrad=Saint Petersburg RU;spb=Saint Petersburg RU;st pete=St. Petersburg US;kiev=Kyiv UA;ldn=London GB;manc=Manchester GB;brum=Birmingham GB;edi=Edinburgh GB;soton=Southampton GB
;usa=United States US;us=United States US;america=United States US;uk=United Kingdom GB;great britain=United Kingdom GB;uae=United Arab Emirates AE;nz=New Zealand NZ;holland=Netherlands NL
;everest=Mount Everest NP;mt everest=Mount Everest NP;fujisan=Mount Fuji JP;fujiyama=Mount Fuji JP;k2=K2 PK;kili=Mount Kilimanjaro TZ;ayers rock=Uluru AU;thera=Santorini GR;thira=Santorini GR
;jfk=John F. Kennedy International Airport US;lax=Los Angeles International Airport US;sfo=San Francisco International Airport US;lhr=Heathrow Airport GB;heathrow=Heathrow Airport GB
;cdg=Charles de Gaulle Airport FR;moma=Museum of Modern Art US;the met=Metropolitan Museum of Art US;golden gate=Golden Gate Bridge US;big ben=Big Ben GB;sagrada familia=Sagrada Família ES
;hagia sophia=Hagia Sophia TR;st peters basilica=St. Peter's Basilica VA;notre dame=Notre-Dame de Paris FR;pantheon=Pantheon IT;mit=Massachusetts Institute of Technology US
;el cap=El Capitan US;empire state=Empire State Building US;opera house=Sydney Opera House AU;corcovado=Christ the Redeemer BR"""

# what people type first. Nothing here decides where a thing is: the name must be found in the data of that country, and
# the list only lifts it above its namesakes. "name CC", most famous first; the order fills the empty box.
KNOWN = """Paris FR;New York US;Tokyo JP;Rome IT;London GB;San Francisco US;Venice IT;Santorini GR;Machu Picchu PE;Mount Fuji JP;Manhattan US;Grand Canyon US;Hallstatt AT;Eiffel Tower FR;Kyoto JP
;Barcelona ES;Istanbul TR;Colosseum IT;Golden Gate Bridge US;Yosemite National Park US;Amsterdam NL;Hong Kong HK;Matterhorn CH;Taj Mahal IN;Rio de Janeiro BR;Manarola IT;Sydney AU;Prague CZ;Petra JO
;Lofoten NO;Central Park US;Dubai AE;Marrakesh MA;Singapore SG;Florence IT;Dubrovnik HR;Lisbon PT;Chicago US;Los Angeles US;Cairo EG;Giza EG;Mont-Saint-Michel FR;Stonehenge GB;Times Square US
;Reykjavik IS;Edinburgh GB;Havana CU;Cape Town ZA;Bangkok TH;Seoul KR;Beijing CN;Shanghai CN;Mumbai IN;Delhi IN;Mexico City MX;Buenos Aires AR;Moscow RU;Saint Petersburg RU;Berlin DE;Vienna AT;Budapest HU
;Athens GR;Jerusalem IL;Madrid ES;Copenhagen DK;Stockholm SE;Oslo NO;Helsinki FI;Dublin IE;Brussels BE;Bruges BE;Zürich CH;Geneva CH;Milan IT;Naples IT;Positano IT;Amalfi IT;Cinque Terre IT;Vernazza IT
;Riomaggiore IT;Siena IT;Pisa IT;Munich DE;Hamburg DE;Seattle US;Boston US;Washington US;Miami US;New Orleans US;Las Vegas US;Honolulu US;Toronto CA;Vancouver CA;Montreal CA;Quebec City CA;Banff CA
;Lake Louise CA;Brooklyn US;Osaka JP;Nara JP;Hiroshima JP;Shibuya JP;Shinjuku JP;Hanoi VN;Ho Chi Minh City VN;Hội An VN;Ha Long Bay VN;Bali ID;Ubud ID;Borobudur ID;Kathmandu NP;Lhasa CN;Varanasi IN;Jaipur IN
;Udaipur IN;Sana'a YE;Muscat OM;Doha QA;Abu Dhabi AE;Tehran IR;Isfahan IR;Samarkand UZ;Bukhara UZ;Tbilisi GE;Lagos NG;Nairobi KE;Zanzibar TZ;Fes MA;Chefchaouen MA;Casablanca MA;Lalibela ET;Timbuktu ML
;Cusco PE;Lima PE;Bogotá CO;Cartagena CO;Medellín CO;Quito EC;La Paz BO;Santiago CL;Valparaíso CL;Ushuaia AR;Guanajuato MX;San Miguel de Allende MX;Oaxaca MX;Auckland NZ;Queenstown NZ;Melbourne AU
;Tower Bridge GB;Big Ben GB;Buckingham Palace GB;Tower of London GB;London Eye GB;Hyde Park GB;Trafalgar Square GB;Westminster Abbey GB;British Museum GB;St Paul's Cathedral GB;The Shard GB;Edinburgh Castle GB
;Hadrian's Wall GB;Snowdon GB;Ben Nevis GB;Loch Ness GB;Giant's Causeway GB;White Cliffs of Dover GB;Cliffs of Moher IE;Skellig Michael IE;Louvre Museum FR;Arc de Triomphe FR;Notre-Dame de Paris FR
;Palace of Versailles FR;Sacré-Cœur FR;Mont Blanc FR;Chamonix FR;Carcassonne FR;Étretat FR;Pont du Gard FR;Millau Viaduct FR;Montmartre FR;Nice FR;Monaco MC;Neuschwanstein Castle DE;Brandenburg Gate DE;Reichstag Building DE
;Cologne Cathedral DE;Zugspitze DE;Königssee DE;Rothenburg ob der Tauber DE;Sagrada Família ES;Park Güell ES;Alhambra ES;Ronda ES;Montserrat ES;Teide ES;Ibiza ES;Guggenheim Museum Bilbao ES;Toledo ES;Seville ES
;Granada ES;Belém Tower PT;Sintra PT;Porto PT;Madeira PT;St. Peter's Basilica VA;Vatican City VA;Pantheon IT;Trevi Fountain IT;Roman Forum IT;Leaning Tower of Pisa IT;Rialto Bridge IT;Mount Vesuvius IT;Pompeii IT
;Mount Etna IT;Stromboli IT;Capri IT;Lake Como IT;Bellagio IT;Tre Cime di Lavaredo IT;Matera IT;Alberobello IT;San Gimignano IT;Milan Cathedral IT;Acropolis of Athens GR;Parthenon GR;Oia GR;Mykonos GR;Meteora GR
;Mount Olympus GR;Delphi GR;Hagia Sophia TR;Blue Mosque TR;Cappadocia TR;Göreme TR;Pamukkale TR;Ephesus TR;Mount Ararat TR;Charles Bridge CZ;Prague Castle CZ;Český Krumlov CZ;Lake Bled SI;Plitvice Lakes National Park HR
;Split HR;Kotor ME;Mostar BA;Bran Castle RO;Red Square RU;Saint Basil's Cathedral RU;Lake Baikal RU;Mount Elbrus RU;Preikestolen NO;Trolltunga NO;Geirangerfjord NO;Reine NO;Bergen NO;Tromsø NO;Svalbard NO;Nordkapp NO
;Kirkjufell IS;Gullfoss IS;Skógafoss IS;Vatnajökull IS;Faroe Islands FO;Jungfrau CH;Eiger CH;Zermatt CH;Interlaken CH;Lauterbrunnen CH;Lucerne CH;Statue of Liberty US;Empire State Building US;Brooklyn Bridge US
;Rockefeller Center US;Chrysler Building US;One World Trade Center US;Grand Central Terminal US;Flatiron Building US;Yankee Stadium US;Alcatraz Island US;Coit Tower US;Lombard Street US;Mount Rushmore US;Mount Rainier US
;Mount St. Helens US;Half Dome US;El Capitan US;Denali US;Zion National Park US;Bryce Canyon National Park US;Arches National Park US;Yellowstone National Park US;Old Faithful US;Grand Teton US;Monument Valley US
;Antelope Canyon US;Horseshoe Bend US;Crater Lake US;Death Valley US;Joshua Tree National Park US;Lake Tahoe US;Mount Whitney US;Devils Tower US;Niagara Falls CA;Hoover Dam US;Space Needle US;Gateway Arch US
;Hollywood US;Hollywood Sign US;Santa Monica Pier US;Venice Beach US;Disneyland US;Golden Gate Park US;White House US;United States Capitol US;Lincoln Memorial US;Washington Monument US;The Pentagon US;Fenway Park US
;Diamond Head US;Mauna Kea US;Kīlauea US;Haleakalā US;Kauai US;Maui US;Key West US;Moraine Lake CA;CN Tower CA;Stanley Park CA;Chichén Itzá MX;Tulum MX;Teotihuacan MX;Popocatépetl MX;Tikal GT;Lake Atitlán GT;Panama Canal PA
;Christ the Redeemer BR;Sugarloaf Mountain BR;Copacabana BR;Iguazu Falls AR;Angel Falls VE;Galápagos Islands EC;Cotopaxi EC;Chimborazo EC;Lake Titicaca PE;Salar de Uyuni BO;Torres del Paine CL;Easter Island CL;Aconcagua AR
;Fitz Roy AR;Perito Moreno Glacier AR;Tokyo Tower JP;Tokyo Skytree JP;Shibuya Crossing JP;Senso-ji JP;Fushimi Inari-taisha JP;Kinkaku-ji JP;Himeji Castle JP;Osaka Castle JP;Itsukushima JP;Shirakawa-go JP;Great Wall of China CN
;Forbidden City CN;Temple of Heaven CN;Potala Palace CN;Zhangjiajie National Forest Park CN;Huangshan CN;Guilin CN;Yangshuo CN;Oriental Pearl Tower CN;Shanghai Tower CN;Three Gorges Dam CN;Victoria Peak HK;Taipei 101 TW;Marina Bay Sands SG
;Gardens by the Bay SG;Petronas Towers MY;Angkor Wat KH;Angkor Thom KH;Bagan MM;Shwedagon Pagoda MM;Wat Arun TH;Grand Palace TH;Phi Phi Islands TH;Railay Beach TH;Sigiriya LK;Mount Everest NP;Annapurna NP;K2 PK;Hampi IN
;Gateway of India IN;Red Fort IN;Golden Temple IN;Mehrangarh IN;Mount Bromo ID;Komodo ID;Krakatoa ID;Raja Ampat ID;Burj Khalifa AE;Palm Jumeirah AE;Burj Al Arab AE;Mecca SA;Western Wall IL;Dome of the Rock IL;Dead Sea JO
;Persepolis IR;Damavand IR;Great Pyramid of Giza EG;Great Sphinx of Giza EG;Luxor EG;Karnak EG;Abu Simbel EG;Mount Sinai EG;Mount Kilimanjaro TZ;Ngorongoro TZ;Serengeti National Park TZ;Maasai Mara KE;Mount Kenya KE
;Victoria Falls ZW;Table Mountain ZA;Cape of Good Hope ZA;Drakensberg ZA;Kruger National Park ZA;Sossusvlei NA;Fish River Canyon NA;Sydney Opera House AU;Sydney Harbour Bridge AU;Bondi Beach AU;Uluru AU;Twelve Apostles AU
;Great Barrier Reef AU;Cradle Mountain AU;Milford Sound NZ;Aoraki / Mount Cook NZ;Mount Taranaki NZ;Tongariro NZ;Bora Bora PF;Moorea PF;Boracay PH;El Nido PH;Chocolate Hills PH;Mayon PH;Seychelles SC;Maldives MV"""

# What the themes read here lack under the name that people use: famous streets, and sights that OpenStreetMap tags only
# as historic. name, city, country, kind, lat, lon. Where the data has the thing under another name, that one gets the key.
FILL = """Champs-Élysées|Paris|FR|street|48.86980|2.30780;Lombard Street|San Francisco|US|street|37.80210|-122.41870;Abbey Road|London|GB|street|51.53210|-0.17730
;Fifth Avenue|New York|US|street|40.75870|-73.97870;Broadway|New York|US|street|40.75900|-73.98450;Wall Street|New York|US|street|40.70600|-74.00880;Ludlow Street|New York|US|street|40.71980|-73.98880
;Oxford Street|London|GB|street|51.51520|-0.14190;La Rambla|Barcelona|ES|street|41.38090|2.17300;Las Vegas Strip|Las Vegas|US|street|36.11470|-115.17280;Hollywood Boulevard|Los Angeles|US|street|34.10160|-118.33260
;Bourbon Street|New Orleans|US|street|29.95870|-90.06530;Shibuya Crossing|Tokyo|JP|square|35.65950|139.70050;Via Condotti|Rome|IT|street|41.90540|12.48080;Royal Mile|Edinburgh|GB|street|55.95060|-3.18510
;Khao San Road|Bangkok|TH|street|13.75890|100.49740;Nyhavn|Copenhagen|DK|street|55.67970|12.59080
;Machu Picchu||PE|ancient site|-13.16310|-72.54500;Matterhorn||CH|peak|45.97640|7.65860;Lofoten||NO|archipelago|68.14750|13.61150;Big Ben|London|GB|tower|51.50073|-0.12463
;Tower of London|London|GB|castle|51.50811|-0.07595;The Shard|London|GB|tower|51.50450|-0.08650;Edinburgh Castle|Edinburgh|GB|castle|55.94859|-3.19992;Louvre Museum|Paris|FR|museum|48.86110|2.33640
;Sacré-Cœur|Paris|FR|church|48.88671|2.34310;Neuschwanstein Castle||DE|castle|47.55757|10.74980;Zugspitze||DE|peak|47.42110|10.98530;Belém Tower|Lisbon|PT|tower|38.69158|-9.21597
;St. Peter's Basilica||VA|church|41.90217|12.45394;Trevi Fountain|Rome|IT|fountain|41.90093|12.48331;Roman Forum|Rome|IT|ancient site|41.89246|12.48532;Pompeii||IT|ancient site|40.74977|14.48689
;Mount Etna||IT|volcano|37.75100|14.99340;Acropolis of Athens|Athens|GR|ancient site|37.97153|23.72575;Cappadocia||TR|landmark|38.64310|34.82890;Ephesus||TR|ancient site|37.93920|27.34120
;Prague Castle|Prague|CZ|castle|50.09000|14.40050;Mount Elbrus||RU|peak|43.35250|42.43790;Svalbard||NO|archipelago|78.22320|15.64690;Rockefeller Center|New York|US|landmark|40.75874|-73.97867
;One World Trade Center|New York|US|tower|40.71274|-74.01338;Coit Tower|San Francisco|US|tower|37.80239|-122.40582;Gateway Arch|St. Louis|US|monument|38.62453|-90.18471;Haleakalā||US|volcano|20.70970|-156.25330
;Lake Titicaca||PE|lake|-15.80000|-69.40000;Senso-ji|Tokyo|JP|temple|35.71477|139.79665;Kinkaku-ji|Kyoto|JP|temple|35.03937|135.72924;Forbidden City|Beijing|CN|palace|39.91634|116.39716
;Shanghai Tower|Shanghai|CN|tower|31.23355|121.50580;Marina Bay Sands|Singapore|SG|landmark|1.28368|103.86070;Angkor Wat||KH|temple|13.41247|103.86699;Angkor Thom||KH|ancient site|13.44130|103.85890
;Shwedagon Pagoda|Yangon|MM|temple|16.79835|96.14950;Phi Phi Islands||TH|archipelago|7.74070|98.77840;Railay Beach||TH|beach|8.01130|98.83750;Annapurna||NP|peak|28.59610|83.82030
;Red Fort|Delhi|IN|castle|28.65616|77.24102;Mehrangarh|Jodhpur|IN|castle|26.29790|73.01840;Krakatoa||ID|volcano|-6.10210|105.42300;Burj Al Arab|Dubai|AE|tower|25.14115|55.18527
;Western Wall|Jerusalem|IL|holy place|31.77672|35.23447;Dome of the Rock|Jerusalem|IL|holy place|31.77803|35.23540;Dead Sea||JO|lake|31.50000|35.48000;Persepolis||IR|ancient site|29.93550|52.89160
;Great Sphinx of Giza|Giza|EG|monument|29.97526|31.13758;Karnak|Luxor|EG|temple|25.71880|32.65730;Mount Kilimanjaro||TZ|volcano|-3.06740|37.35560;Maasai Mara||KE|nature reserve|-1.49000|35.14390
;Drakensberg||ZA|mountains|-28.73170|28.90000;Fish River Canyon||NA|canyon|-27.58890|17.61500;Mount Taranaki||NZ|volcano|-39.29680|174.06340;Chocolate Hills||PH|landmark|9.79700|124.16800
;Mayon||PH|volcano|13.25480|123.68610;Twelve Apostles||AU|rock|-38.66590|143.10440;Empire State Building|New York|US|tower|40.74844|-73.98566;Flatiron Building|New York|US|tower|40.74106|-73.98970
;Petronas Towers|Kuala Lumpur|MY|tower|3.15785|101.71165;Camp Nou|Barcelona|ES|stadium|41.38090|2.12280
;Prado Museum|Madrid|ES|museum|40.41380|-3.69210;Uffizi Gallery|Florence|IT|museum|43.76780|11.25530;Griffith Observatory|Los Angeles|US|observatory|34.11840|-118.30040;Gyeongbokgung|Seoul|KR|palace|37.57960|126.97700
;Heidelberg Castle|Heidelberg|DE|castle|49.41060|8.71530;Hearst Castle||US|castle|35.68520|-121.16810;Terracotta Army|Xi'an|CN|ancient site|34.38440|109.27850;Okavango Delta||BW|wetland|-19.30000|22.90000
;Meteora||GR|landmark|39.72170|21.63060;Ajanta Caves||IN|ancient site|20.55190|75.70330;Ellora Caves||IN|ancient site|20.02680|75.17920;Rainbow Mountain||PE|peak|-13.86940|-71.30290;Marble Caves||CL|cave|-46.65750|-72.62750
;Tiger Leaping Gorge||CN|canyon|27.21670|100.13330;Ponte Vecchio|Florence|IT|bridge|43.76800|11.25310;Spanish Steps|Rome|IT|square|41.90600|12.48280;St. Mark's Square|Venice|IT|square|45.43410|12.33880
;Florence Cathedral|Florence|IT|church|43.77310|11.25600;Piccadilly Circus|London|GB|square|51.51010|-0.13420;Checkpoint Charlie|Berlin|DE|landmark|52.50740|13.39040;Moulin Rouge|Paris|FR|landmark|48.88410|2.33230
;Valley of the Kings|Luxor|EG|ancient site|25.74020|32.60140;Prambanan||ID|temple|-7.75200|110.49150;Tanah Lot||ID|temple|-8.62120|115.08680;Tiger's Nest||BT|temple|27.49190|89.36340;Kiyomizu-dera|Kyoto|JP|temple|34.99490|135.78500
;Meiji Shrine|Tokyo|JP|temple|35.67640|139.69930;N Seoul Tower|Seoul|KR|tower|37.55120|126.98820;Summer Palace|Beijing|CN|palace|39.99990|116.27550;Masada||IL|ancient site|31.31560|35.35390;Baalbek||LB|ancient site|34.00690|36.20390
;Casa Batlló|Barcelona|ES|landmark|41.39170|2.16490;Casa Milà|Barcelona|ES|landmark|41.39530|2.16190;Palenque ruins||MX|ancient site|17.48400|-92.04630;Uxmal||MX|ancient site|20.35930|-89.77140;Rano Raraku||CL|ancient site|-27.12240|-109.28890
;Nazca Lines||PE|ancient site|-14.73900|-75.13000;Sacsayhuamán|Cusco|PE|ancient site|-13.50980|-71.98160;Delicate Arch||US|rock|38.74360|-109.49930;Mesa Arch||US|rock|38.38940|-109.86370;Fallingwater||US|landmark|39.90630|-79.46780
;Independence Hall|Philadelphia|US|landmark|39.94890|-75.15000;Graceland|Memphis|US|landmark|35.04770|-90.02600;The Alamo|San Antonio|US|landmark|29.42600|-98.48610;Pike Place Market|Seattle|US|landmark|47.60970|-122.34220
;Fisherman's Wharf|San Francisco|US|landmark|37.80800|-122.41770;Palace of Fine Arts|San Francisco|US|landmark|37.80290|-122.44840;Painted Ladies|San Francisco|US|landmark|37.77630|-122.43280;High Line|New York|US|park|40.74800|-74.00480
;Guggenheim Museum|New York|US|museum|40.78300|-73.95900;Windsor Castle||GB|castle|51.48390|-0.60440;Stirling Castle|Stirling|GB|castle|56.12380|-3.94770;Eilean Donan Castle||GB|castle|57.27400|-5.51610;Old Man of Storr||GB|rock|57.50750|-6.18300
;Durham Cathedral|Durham|GB|church|54.77320|-1.57620;St Michael's Mount||GB|castle|50.11700|-5.47770;Durdle Door||GB|rock|50.62120|-2.27680;Newgrange||IE|ancient site|53.69470|-6.47550;Blarney Castle||IE|castle|51.92910|-8.57090
;Château de Chambord||FR|castle|47.61610|1.51700;Château de Chenonceau||FR|castle|47.32490|1.07030;Carnac stones||FR|ancient site|47.59250|-3.08280;Hohensalzburg Fortress|Salzburg|AT|castle|47.79500|13.04710
;Jungfraujoch||CH|pass|46.54740|7.98500;Chillon Castle||CH|castle|46.41420|6.92750;Geysir||IS|landmark|64.31040|-20.30240;Blue Lagoon||IS|landmark|63.88040|-22.44950;Reynisfjara||IS|beach|63.40440|-19.04440
;Auschwitz-Birkenau||PL|monument|50.03430|19.17840;Malbork Castle||PL|castle|54.03970|19.02780;Topkapı Palace|Istanbul|TR|palace|41.01150|28.98340;Galata Tower|Istanbul|TR|tower|41.02560|28.97410;Grand Bazaar|Istanbul|TR|landmark|41.01070|28.96810
;Mount Nemrut||TR|ancient site|37.98080|38.74060;Hermitage Museum|Saint Petersburg|RU|museum|59.94040|30.31380;Sheikh Zayed Grand Mosque|Abu Dhabi|AE|holy place|24.41280|54.47500;Kaaba|Mecca|SA|holy place|21.42250|39.82620
;Great Zimbabwe||ZW|ancient site|-20.26740|30.93380;Great Mosque of Djenné||ML|holy place|13.90520|-4.55530
;Montserrat||ES|mountains|41.59330|1.83760;Giant's Causeway||GB|landmark|55.24080|-6.51160;Ngorongoro||TZ|crater|-3.17000|35.58000;Westminster Abbey|London|GB|church|51.49930|-0.12730
;Christ the Redeemer|Rio de Janeiro|BR|monument|-22.95190|-43.21050
;Hollywood|Los Angeles|US|neighbourhood|34.09280|-118.32870;Horseshoe Bend||US|landmark|36.87910|-111.51040;Shirakawa-go||JP|village|36.25780|136.90610;Great Wall of China|Beijing|CN|wall|40.43190|116.57040
;Huangshan||CN|mountains|30.13300|118.16700;Zhangjiajie National Forest Park||CN|national park|29.32500|110.43400;Antelope Canyon||US|canyon|36.86190|-111.37430;Petra||JO|ancient site|30.32850|35.44440
;Abu Simbel||EG|temple|22.33720|31.62580;Tongariro||NZ|volcano|-39.15700|175.63200;Teotihuacan||MX|ancient site|19.69250|-98.84380;Bagan||MM|ancient site|21.17170|94.85850;Sigiriya||LK|ancient site|7.95700|80.76030
;Victoria Falls||ZW|waterfall|-17.92430|25.85720;Niagara Falls||CA|waterfall|43.07920|-79.07470"""

KINDS = {"national_park": "national park", "cave_entrance": "cave", "mountain_range": "mountains", "bare_rock": "rock", "stone": "rock", "nature_reserve": "nature reserve", "protected": "nature reserve",
         "bridge_support": "bridge", "bridge_structure": "bridge", "civic": "building", "public": "building", "service": "building", "government": "building", "plaza": "square",
         "pedestrian": "square", "city_wall": "wall", "base": "military base", "tree_row": "trees", "tree": "tree", "saddle": "pass", "islet": "island", "volcanic_caldera_rim": "crater", "meteor_crater": "crater", "wood": "forest", "scrub": "nature", "heath": "nature",
         "grassland": "nature", "grass": "nature", "international_airport": "airport", "regional_airport": "airport", "municipal_airport": "airport", "private_airport": "airfield", "airstrip": "airfield",
         "military_airport": "airfield", "stream": "river", "canal": "canal", "tidal_channel": "strait", "footbridge": "bridge", "viaduct": "bridge", "aqueduct": "bridge", "suspension": "bridge", "covered": "bridge",
         "boardwalk": "pier", "communication_tower": "tower", "observation": "tower", "bell_tower": "tower", "water_tower": "tower", "lighthouse": "lighthouse", "railway_station": "station",
         "subway_station": "station", "railway_halt": "station", "garden": "garden", "archaeological_site": "ancient site", "recreation_ground": "park", "pitch": "sports ground", "golf_course": "golf course",
         "macrohood": "neighbourhood", "neighborhood": "neighbourhood", "microhood": "neighbourhood", "localadmin": "area", "county": "area", "dependency": "country"}
# never something to stand in front of, however well tagged
DROP = set("""bus_stop bus_station bus_route stop_position platform parking parking_space parking_entrance bicycle_parking motorcycle_parking power_line power_pole power_tower minor_line cable substation transformer
transmission_tower generator plant pipeline fire_hydrant manhole recycling waste_basket waste_disposal toilets atm vending_machine post_box post_office motorway_junction office roof aboriginal_land camp_site bicycle_rental milestone bench drinking_water information
street_lamp traffic_signals crossing stop give_way toll_booth charging_station subway_station railway_halt taxi_stand block bollard barrier fence hedge kerb gate residential farmland farmyard farm
allotments commercial retail industrial construction brownfield greenfield landfill depot garages religious institutional education kindergarten school clinic doctors zoo_enclosure swimming_pool
wastewater drain ditch stream cemetery grave_yard pond species_management_area spring tree reservoir basin helipad hospital college artwork fountain memorial fish_pond playground dog_park tree_row shrub shrubbery track fairway bunker green tee rough water_hazard driving_range lateral_water_hazard pump sewer storage_tank silo
communication_line mobile_phone_tower cooling utility_pole insulator catenary_mast connection switch terminal portal compensator bird_hide picnic_table giving_box dam_gate wastewater_plant""".split())
LIFT = {"national_park": 7, "stadium": 3, "lighthouse": 0, "peak": 3, "volcano": 7, "island": 8, "archipelago": 6, "bridge": 4, "tower": 4, "waterfall": 6, "castle": 5, "beach": 4, "lake": 3, "mountain_range": 2,
        "international_airport": 8, "airport": 5, "university": 3, "archaeological_site": 6, "tree": -14, "stream": -12, "river": -4, "canal": -4, "pitch": -12, "cemetery": -6, "forest": -4, "wood": -6, "dam": 0,
        "railway_station": -6, "station": -6, "hospital": -8, "golf_course": -8, "military": -8, "grass": -6, "islet": -3, "wetland": -4, "nature_reserve": -4, "protected": -4}


def known():
    for x in KNOWN.replace("\n", "").split(";"):
        yield x[:-3].strip(), x[-2:]


# ---------------------------------------------------------------------------------------------------------------------
# Records

class Rec:
    __slots__ = ("name", "keys", "where", "kind", "lat", "lon", "score", "qid", "r", "div", "cc", "top")


def _fame(names: int, qid: str | None) -> float:
    """How many languages name it, and how early Wikidata met it (its first ids went to what most Wikipedias had)."""
    import math
    q = max(0.0, 7.6 - math.log10(max(int(qid[1:]), 1))) if qid and qid[1:].isdigit() else 0.0
    return 25 * math.log10(1 + names) + 5.5 * q


def _keys(prim: str, common: list[str], other: list[str], score: float) -> tuple[str, set[str]]:
    """The name to show, and every key that finds it; better known things answer in more languages."""
    com: dict[str, str] = {}
    for x in common:
        k, v = x.split("=", 1)
        com.setdefault(k, v)
    en = com.get("en")
    if en and len(en) > 60:
        en = None
    show = en or prim
    if not en and not latin(prim):
        parts = [p.strip() for p in re.split(r" / |/| - ", prim) if latin(p) and len(p.strip()) > 2]
        show = parts[0] if parts else next((com[k] for k in ("ja-Latn", "ko-Latn", "zh-Latn-pinyin", "zh-Latn", "fr", "de", "es", "it") if k in com and latin(com[k])), prim)
    keys = {prim, show}
    if score >= 30:
        keys |= {p for p in re.split(r" / |/|;| \(|\)", prim) if len(p.strip()) > 2}
    langs = None if score >= 62 else MAJOR if score >= 45 else SOME if score >= 32 else {"en"}
    keys |= {v for k, v in com.items() if langs is None or k in langs or (score >= 32 and "Latn" in k)}
    for x in other:
        k, v = x.split("=", 1)
        kind, lang = k.split(":", 1)
        if len(v) < 40 and (score >= 62 or (score >= 45 and (not lang or lang in MAJOR)) or (score >= 32 and lang in ("", "en"))) and not (kind == "official" and score < 62):
            if kind == "short" and len(v) < 3:
                continue  # car plates and the like
            keys.add(v)
    return show, {k for k in map(norm, keys) if k and len(k) <= 48 and max(k) <= "\uffff"}


def _countries(t) -> tuple[dict, dict]:
    """country code -> (English name, words that mean it); region code -> the same."""
    import pyarrow as pa
    import pyarrow.compute as pc
    extra = {"US": "usa america us", "GB": "uk britain great britain", "AE": "uae emirates", "NL": "holland", "NZ": "nz", "CZ": "czech republic czechia", "KR": "korea", "TR": "turkey", "CD": "congo", "BA": "bosnia"}
    c, r = {}, {}
    rows = t.filter(pc.is_in(t["subtype"], value_set=pa.array(["country", "dependency", "region"]))).select(["names", "subtype", "country", "region"]).to_pylist()
    rows.sort(key=lambda x: len(x["names"]["common"] or []))
    for x in rows:
        n = x["names"]
        com = dict(n["common"] or [])
        show = com.get("en") or n["primary"]
        words = {norm(show), norm(n["primary"])}
        if x["subtype"] == "region":
            code = (x["region"] or "").split("-")[-1]
            if x["region"]:
                r[x["region"]] = (show, words | ({code.lower()} if code.isalpha() else set()))
        elif x["country"]:
            words |= {norm(com[k]) for k in ("fr", "de", "es", "it", "pt") if k in com} | {x["country"].lower()}
            words |= {norm(v["value"]) for v in n["rules"] or [] if v["value"] and v["variant"] != "common" and v["language"] in (None, "en")}
            c[x["country"]] = (show, words | {extra.get(x["country"], "")})
    return c, r


class Regions:
    """Region and country once for all files: [region, row of the country, words that also mean it] and [country, words]."""

    def __init__(self, C, R):
        self.C, self.R, self.at, self.rows, self.lands, self.land = C, R, {}, [], [], {}

    def __call__(self, rg: str | None, cc: str | None) -> int:
        key = (rg, cc)
        if key not in self.at:
            cn, cw = self.C.get(cc, (cc or "", set()))
            rn, rw = self.R.get(rg, ("", set()))
            if cc not in self.land:
                self.land[cc] = len(self.lands)
                self.lands.append([cn, self.words(cw, cn)])
            self.at[key] = len(self.rows)
            self.rows.append([rn if rn != cn else "", self.land[cc], self.words(rw, rn)])
        return self.at[key]

    @staticmethod
    def words(more, shown: str) -> str:
        return " ".join(sorted({w for s in more for w in s.split()} - set(norm(shown).split())))


def _divisions(raw: Path, villages: bool):
    import math
    import numpy as np
    import pyarrow.compute as pc
    import pyarrow.parquet as pq
    import shapely
    t = pq.read_table(raw / "division.parquet", columns=["id", "names", "subtype", "class", "country", "region", "population", "wikidata", "geometry"])
    C, R = _countries(t)
    sub, cls = t["subtype"], t["class"]
    pop, wd = pc.fill_null(t["population"], 0), t["wikidata"].is_valid()
    nl = _arr([len(x) if x is not None else 0 for x in pc.struct_field(t["names"], "common").to_pylist()])
    town = pc.fill_null(pc.is_in(cls, value_set=_arr(["city", "town"])), False)
    vill = pc.fill_null(pc.equal(cls, "village"), False)
    loc = pc.equal(sub, "locality")
    keep = pc.and_(loc, pc.or_(pc.or_(town, pc.greater(pop, 9)), pc.or_(pc.and_(wd, pc.or_(vill, pc.greater_equal(nl, 1))), pc.and_(vill, pc.greater_equal(nl, 0 if villages else 3)))))
    hood = pc.and_(pc.is_in(sub, value_set=_arr(["macrohood", "neighborhood", "microhood"])), pc.or_(wd, pc.greater(pop, 3000)))
    big = pc.is_in(sub, value_set=_arr(["country", "dependency", "region"]))
    mid = pc.and_(pc.is_in(sub, value_set=_arr(["county", "localadmin"])), wd)
    keep = pc.and_(pc.or_(pc.or_(keep, hood), pc.or_(big, mid)), pc.is_valid(pc.struct_field(t["names"], "primary")))
    k = t.filter(keep)
    where_chain = {}
    h = pq.read_table(raw / "division.parquet", columns=["id", "hierarchies"]).filter(pc.and_(keep, hood))
    chains = {i: [d["division_id"] for d in (c[0] if c else []) if d["subtype"] in ("locality", "county", "localadmin")] for i, c in zip(h["id"].to_pylist(), h["hierarchies"].to_pylist())}
    need = {x for v in chains.values() for x in v}
    m = t.filter(pc.is_in(t["id"], value_set=_arr(sorted(need)))).select(["id", "names", "subtype", "population"])
    city = {}
    for i, n, s, p in zip(m["id"].to_pylist(), m["names"].to_pylist(), m["subtype"].to_pylist(), m["population"].to_pylist()):
        com = dict(n["common"] or [])
        city[i] = ((com.get("en") if not latin(n["primary"]) or len(com) > 20 else None) or n["primary"], (s == "locality") * 10 + math.log10(10 + (p or 0)))
    for i, c in chains.items():
        c = [city[x] for x in c if x in city and x != i]
        where_chain[i] = max(c, key=lambda x: x[1])[0] if c else None
    del t, h, m
    pts = shapely.get_coordinates(shapely.from_wkb(k["geometry"].to_numpy(zero_copy_only=False)))
    out, anchors, G = [], [], Regions(C, R)
    n_ = k["names"].combine_chunks()
    prim, common, rules = n_.field("primary").to_pylist(), n_.field("common"), n_.field("rules")
    cols = [k[c].to_pylist() for c in ("id", "subtype", "class", "country", "region", "population", "wikidata")]
    base = {"city": 14, "town": 7, "village": 0, "hamlet": -3}
    for j, (i, s, c, cc, rg, p, q) in enumerate(zip(*cols)):
        com = [f"{a}={b}" for a, b in (common[j].as_py() or []) if b]
        oth = [f"{x['variant']}:{x['language'] or ''}={x['value']}" for x in (rules[j].as_py() or []) if x["value"] and x["variant"] != "common"]
        x = Rec()
        x.qid, x.div, x.cc, x.r, x.top = q, s, cc, 0, 0
        f = _fame(len(com), q)
        if s in ("country", "dependency"):
            score = 74 + f * .15
        elif s == "region":
            score = 17 + f * .55
        elif s in ("county", "localadmin"):
            score = 8 + f * .42
        elif s == "locality":
            score = 5.8 * math.log10(max(p or 0, 30)) + f * .47 + base.get(c, 0)
        else:
            score = (18 if s == "macrohood" else 14) + f * .5
        x.score = min(score, 99.0)
        if s in ("county", "localadmin") and x.score < 13:
            continue
        x.name, x.keys = _keys(prim[j], com, oth, x.score)
        if s in ("country", "dependency"):
            x.kind, x.where = "country", ""
        else:
            top, at = where_chain.get(i), G(rg, cc)
            rn, cn = G.rows[at][0], G.lands[G.rows[at][1]][0]
            x.where = f"{top}|{at}" if top and top != x.name else -at - 1 if x.name == rn else at if x.name != cn else ""
            x.kind = KINDS.get(s, s) if s != "locality" else (c or ("town" if (p or 0) > 5000 else "village"))
        x.lon, x.lat = float(pts[j, 0]), float(pts[j, 1])
        out.append(x)
        if s == "locality":
            anchors.append((x.lat, x.lon, p or 0, c in ("city", "town") or (p or 0) > 3000, x.name, rg, cc))
    return out, anchors, G


def _arr(v):
    import pyarrow as pa
    return pa.array(v)


def _xyz(lat, lon):
    import numpy as np
    a, o = np.radians(lat), np.radians(lon)
    return np.column_stack([np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)])


def _landmarks(raw: Path, anchors, G: Regions):
    import math
    import numpy as np
    import pyarrow as pa
    import pyarrow.parquet as pq
    from scipy.spatial import cKDTree
    out = []
    for ty in ("infrastructure", "land", "land_use", "water", "building"):
        files = sorted(raw.glob(f"{ty}-*.parquet"))
        t = pa.concat_tables([pq.read_table(f) for f in files])
        n0 = len(out)
        for name, com, oth, q, sub, cls, x0, y0, x1, y1 in zip(*(t[c].to_pylist() for c in ("name", "common", "other", "wikidata", "subtype", "class", "xmin", "ymin", "xmax", "ymax"))):
            if cls in DROP or sub in ("transit", "power", "communication", "pedestrian", "barrier", "waste_management", "utility", "transportation") and not (q and len(com) >= 3):
                continue
            n = len(com)
            size = max(y1 - y0, (x1 - x0) * math.cos(math.radians((y0 + y1) / 2))) * 111320
            if not q and (n < 4 if ty == "building" else n < 8):
                continue
            x = Rec()
            if ty != "building" and (not q or int(q[1:]) > 3_000_000):
                n = min(n, 7)  # a few towns have every fence named in fifty languages
            s = 13 + _fame(n, q) * .62 + LIFT.get(cls, 0)
            if ty == "building":
                s += 8  # its id is not in the data, so it has only its languages to show for itself
            if q is None and ty != "building":
                s -= 12
            if size > 150000 and cls not in ("island", "archipelago", "mountain_range", "lake"):
                s -= 6
            x.score = max(1.0, min(s, 92.0))
            if x.score < (14 if cls in ("peak", "island", "waterfall", "volcano", "castle") else 16):
                continue
            x.name, x.keys = _keys(name, com, oth, x.score)
            if len(x.name) > 70:
                continue
            x.kind = KINDS.get(cls) or (cls.replace("_", " ") if cls and cls != "yes" else KINDS.get(sub) or ("building" if ty == "building" else (sub or "place").replace("_", " ")))
            x.lat, x.lon, x.qid, x.div, x.r, x.cc, x.top = (y0 + y1) / 2, (x0 + x1) / 2, q, None, int(min(size / 2, 99900) / 100), None, 0
            out.append(x)
        print(f"  {ty}: {len(out) - n0:,} of {len(t):,}", flush=True)
    n0 = len(out)
    out += _sights(raw)
    print(f"  place: {len(out) - n0:,}", flush=True)
    out += _natural(raw)
    # where each of them is: the town that a person would name, else the region
    A = np.array([(a[0], a[1], a[2], a[3]) for a in anchors])
    towns = np.flatnonzero(A[:, 3] > 0)
    P = _xyz(np.array([x.lat for x in out]), np.array([x.lon for x in out]))
    _, near = cKDTree(_xyz(A[:, 0], A[:, 1])).query(P, workers=2)
    d, idx = cKDTree(_xyz(A[towns, 0], A[towns, 1])).query(P, k=40, workers=2)
    km = d * 6371
    weight = np.log10(A[towns, 2] + 300)[idx] - 1.45 * np.log10(km + 3)
    pick = weight.argmax(1)
    for i, x in enumerate(out):
        a = anchors[near[i]]
        j = towns[idx[i, pick[i]]]
        b = anchors[j]
        far = km[i, pick[i]]
        x.cc = a[6]
        wild = x.kind in ("peak", "volcano", "mountains", "river", "island", "lake", "glacier", "archipelago", "desert", "national park", "peninsula", "strait", "sea", "ocean", "bay", "valley", "plateau")
        ok = far < min(8 + 6 * max(0.0, math.log10((b[2] or 1) / 1e4)), 30) * (.6 if wild else 1) and b[6] == a[6] and x.r < 150
        x.where = f"{b[4]}|{G(b[5], b[6])}" if ok else G(a[5], a[6])
    return out


def _natural(raw: Path):
    for k in NATURAL_KINDS:
        for f in json.loads((raw / f"natural-{k}.json").read_text())["features"]:
            p = f["properties"]
            name = p.get("name_en") or p.get("name")
            if not name:
                continue
            x = Rec()
            x.lon, x.lat = f["geometry"]["coordinates"][:2]
            x.score = (58 if k == "airports" else 52) - 3.2 * (p.get("scalerank") or 9)
            _, x.keys = _keys(name, [f"{a[5:]}={v}" for a, v in p.items() if a.startswith("name_") and v and a[5:] in MAJOR], [], x.score)
            x.keys.add(norm(p["name"]))
            x.name, x.kind, x.qid = name, "airport" if k == "airports" else {"mountain": "peak", "spot elevation": "peak"}.get(p["featurecla"], p["featurecla"]), p.get("wikidataid") or None
            if k == "airports" and len(p.get("iata_code") or "") == 3:
                x.keys.add(p["iata_code"].lower())
            x.div, x.r, x.cc, x.top = None, -1, None, 0  # -1: drawn for a map of the world, so only its fame counts, never its position
            yield x


def _sights(raw: Path):
    """Landmarks of the places theme that at least three people have put in by the same name at the same spot."""
    import math
    import pyarrow.parquet as pq
    by: dict = {}
    for f in sorted(raw.glob("place-*.parquet")):
        t = pq.read_table(f)
        for n, c, q, lo, la in zip(*(t[k].to_pylist() for k in ("name", "class", "confidence", "lon", "lat"))):
            if len(n) <= 60:
                k = norm(n)
                if len(k) > 3 or (k and not latin(k)):
                    by.setdefault((k, int(la * 10 // 1), int(lo * 7 // 1)), []).append((n, c, q, la, lo))
    for (k, _, _), g in by.items():
        w = [v for v in k.split(" ") if v not in LEAD and v not in PLAIN and not v.isdigit()]
        if not w:
            continue
        if len(g) < 3:
            v = max(g, key=lambda v: v[2])
            if v[1] in SURE and v[2] >= SURE[v[1]] and len(k.split(" ")) > 1:
                x = Rec()
                x.name, x.keys, x.kind, x.score, x.lat, x.lon = v[0], {k}, SIGHTS[v[1]], 17.0, v[3], v[4]
                x.qid, x.div, x.r, x.cc, x.top = None, None, 0, None, 0
                yield x
            continue
        la, lo = sorted(v[3] for v in g)[len(g) // 2], sorted(v[4] for v in g)[len(g) // 2]
        near = sum(abs(v[3] - la) + abs(v[4] - lo) < .012 for v in g)  # a chain or a common word is spread over the town
        if near < 3 or near < len(g) * .4:
            continue
        names, classes = [v[0] for v in g], [v[1] for v in g]
        x = Rec()
        x.name = max(sorted(set(names)), key=lambda v: (names.count(v), v != v.lower() and v != v.upper()))
        x.kind = SIGHTS[max(sorted(set(classes)), key=lambda v: (classes.count(v), v not in ("park", "geographic_entities", "stadium_arena", "place_of_worship")))]
        x.score = 9 + 21 * math.log10(near) + 5 * max(v[2] for v in g)
        x.keys, x.lat, x.lon, x.qid, x.div, x.r, x.cc, x.top = {k}, la, lo, None, None, 0, None, 0
        yield x


def _merge(recs: list) -> list:
    """One record per thing: the same id once, and the same name once within its reach."""
    import math
    rank = {"locality": 3, "macrohood": 2, "country": 4, "dependency": 4}
    by: dict = {}
    for x in recs:
        if x.qid:
            by.setdefault(x.qid, []).append(x)
    gone = set()

    off = []

    def into(a, b):
        gone.add(id(b))
        a.keys |= b.keys
        if b.r < 0:
            off.append(math.hypot(a.lat - b.lat, (a.lon - b.lon) * math.cos(math.radians(a.lat))) * 111)
        a.score = max(a.score, b.score if b.div != "region" else 0)
        a.r = max(a.r, b.r) if not a.div else a.r
        a.qid = a.qid or b.qid

    for g in by.values():
        if len(g) > 1:
            g.sort(key=lambda x: (-rank.get(x.div, 0), 0 if x.div else -x.r, -x.score))
            for b in g[1:]:
                into(g[0], b)
    recs = [x for x in recs if id(x) not in gone]
    by = {}
    for x in recs:
        by.setdefault(norm(x.name), []).append(x)

    def reach(x):
        return {"country": 400, "dependency": 200, "region": 90, "county": 40, "localadmin": 25, "locality": 6}.get(x.div, 12 if x.r < 0 else 3 + x.r * .1 if x.kind != "river" else 200)

    for g in by.values():
        if len(g) < 2:
            continue
        g.sort(key=lambda x: (x.r < 0, -(rank.get(x.div, 0) >= 3), -x.score))
        kept: dict = {}
        for b in g:
            hit = None
            wide = reach(b) > 30
            c = (int(b.lat // 1), int(b.lon // 1))
            pool = [a for v in kept.values() for a in v] if wide else [a for u in (-1, 0, 1) for w in (-1, 0, 1) for a in kept.get((c[0] + u, c[1] + w), ())]
            for a in pool:
                dx = (a.lon - b.lon) * 111 * math.cos(math.radians(a.lat))
                if math.hypot(dx, (a.lat - b.lat) * 111) < max(min(reach(a), 15), reach(b)) and not (a.kind == "country" and b.div == "locality"):
                    hit = a
                    break
            if hit:
                into(hit, b)
            else:
                kept.setdefault(c, []).append(b)
    alone = [x for x in recs if id(x) not in gone and x.r < 0]
    off.sort()
    if off:
        print(f"  Natural Earth: {len(off)} matched, {off[len(off) // 2]:.1f} km off in the middle, {off[len(off) * 9 // 10]:.1f} km at 90%; {len(alone)} alone are left out", flush=True)
    return [x for x in recs if id(x) not in gone and x.r >= 0]


def _lift(recs: list, G: Regions) -> list[str]:
    """The hand lists: abbreviations, fame, and the few famous streets. Gives back what was not found."""
    want: dict[str, list] = {}
    pairs = list(known())
    abbr = [(a.strip(), b[:-3].strip(), b[-2:]) for a, b in (x.split("=") for x in ABBR.replace("\n", "").split(";"))]
    for n, _ in pairs:
        want.setdefault(norm(n), [])
    for _, n, _ in abbr:
        want.setdefault(norm(n), [])
    for x in recs:
        for k in x.keys:
            if k in want:
                want[k].append(x)
    cities = {}
    for x in recs:
        if x.kind == "city" and x.score > 60:
            cities.setdefault((x.name, x.cc), x)
    by_deg: dict = {}
    for x in recs:
        if x.score > 24 and x.div is None:
            by_deg.setdefault((int(x.lat // 1), int(x.lon // 1)), []).append(x)
    filled = {}
    for f in FILL.replace("\n", "").split(";"):
        n, city, cc, kind, la, lo = f.split("|")
        la, lo, own = float(la), float(lo), {w for w in norm(n).split(" ") if w not in LEAD and len(w) > 3}
        far = .03 if kind in ("peak", "volcano", "lake", "archipelago") else .004
        same = [x for u in (-1, 0, 1) for w in (-1, 0, 1) for x in by_deg.get((int(la // 1) + u, int(lo // 1) + w), ())
                if abs(x.lat - la) < far and abs(x.lon - lo) < far * 1.5 and own <= set(norm(x.name).split(" ")) and not x.top] if kind != "street" else []
        if same:
            x = max(same, key=lambda x: x.score)
            x.keys.add(norm(n))
            x.name, x.lat, x.lon, x.kind = n, la, lo, kind
        else:
            x = Rec()
            x.name, x.keys, x.kind, x.lat, x.lon, x.qid, x.r, x.div, x.cc, x.top = n, {norm(n)}, kind, la, lo, None, 2, None, cc, 0
            host = cities.get((city, cc))
            at = host.where if host and isinstance(host.where, int) and host.where >= 0 else G(None, cc)
            x.where, x.score = f"{city}|{at}" if city else at, 66.0
            recs.append(x)
        if city == "Jerusalem":
            x.where = f"{city}|{G(None, None)}"  # whose the Old City is, a search box need not say
        x.score, x.top = max(x.score, 66.0), x.top or 1
        filled[norm(n), cc] = x
        want.setdefault(norm(n), []).append(x)

    def best(n, cc, abbr=False):
        if (norm(n), cc) in filled:
            return filled[norm(n), cc]
        got = [x for x in want[norm(n)] if x.cc == cc and (x.top < 2 or abbr)] or [x for x in want[norm(n)] if x.score > 40 and x.div is None]
        return max(got, key=lambda x: x.score + 8 * (norm(x.name) == norm(n)) - 30 * (x.div in ("region", "county", "localadmin")), default=None)

    missing = []
    for i, (n, cc) in enumerate(pairs):
        x = best(n, cc)
        if x is None:
            missing.append(f"{n} {cc}")
            continue
        x.score = max(x.score, 88 - 18 * i / len(pairs))
        x.top = max(x.top, 2 + len(pairs) - i)
        x.name = n
    for a, n, cc in abbr:
        x = best(n, cc, True)
        if x is None:
            missing.append(f"{a}={n} {cc}")
        else:
            x.keys.add(norm(a))
    return missing


# ---------------------------------------------------------------------------------------------------------------------
# Files

DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def _pack(v: int, width: int) -> str:
    out = ""
    for _ in range(width):
        out = DIGITS[v & 63] + out
        v >>= 6
    assert v == 0
    return out


def _write(path: Path, rows, K) -> int:
    """rows: (key, whether it starts inside the name, record). The key is left out where it is the name's own.

    g holds sixteen characters a row, six bits each: latitude + 90 and longitude + 180 in 1e-5 degrees (5 + 5), which `w` (2),
    kind (2), score (2). That is half of what the numbers take in JSON.
    """
    wi, ws, n, g, r, keys = {}, [], [], [], {}, {}
    for key, how, x in rows:
        if x.where not in wi:
            wi[x.where] = len(ws)
            ws.append(x.where)
        i = len(n)
        if how or key != norm(x.name):
            keys[i] = ("~" if how else "") + key
        n.append(x.name)
        g.append(_pack(round((min(max(x.lat, -90), 90) + 90) * 1e5), 5) + _pack(round((x.lon + 180) % 360 * 1e5), 5) + _pack(wi[x.where], 2) + _pack(K[x.kind], 2) + _pack(max(0, round(x.score)), 2))
        if x.r > 2:
            r[i] = x.r
    b = json.dumps({"w": ws, "n": n, "g": "".join(g), "q": keys, "r": r}, ensure_ascii=False, separators=(",", ":")).encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b)
    return len(b)


def bake(raw: Path, out: Path, villages: bool, chunk: int = 1100, head: int = 120):
    import shutil
    if out.exists() and any(out.iterdir()) and not (out / "manifest.json").is_file():
        raise SystemExit(f"{out} holds something else; give a folder that is empty or made by this tool")
    t0 = time.time()
    recs, anchors, G = _divisions(raw, villages)
    print(f"divisions: {len(recs):,} ({time.time() - t0:.0f} s)", flush=True)
    recs += _landmarks(raw, anchors, G)
    print(f"with landmarks: {len(recs):,} ({time.time() - t0:.0f} s)", flush=True)
    recs = _merge(recs)
    print(f"one of each: {len(recs):,} ({time.time() - t0:.0f} s)", flush=True)
    for m in _lift(recs, G):
        print("  not in the data:", m)
    rows = []
    for x in recs:
        own = set(x.keys)
        rows += [(k, 0, x) for k in own]
        if x.score < 30:
            continue
        late = set()
        for k in own if x.score >= 62 else {norm(x.name)}:
            p = k.split(" ")
            for i in range(1, len(p)):
                rest = " ".join(p[i:])
                if len(rest) > 2 and p[i] not in LEAD and (x.score >= 38 or all(w in LEAD for w in p[:i])):
                    late.add(rest)
        rows += [(k, 1, x) for k in late - own]
    rows.sort(key=lambda r: (r[0], -r[2].score))
    print(f"{len(rows):,} keys ({time.time() - t0:.0f} s)", flush=True)
    kinds = sorted({x.kind for x in recs})
    K = {k: i for i, k in enumerate(kinds)}
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    starts = [rows[i][0] for i in range(0, len(rows), chunk)]
    size = [_write(out / "s" / f"{i // 100}" / f"{i}.json", rows[i * chunk:(i + 1) * chunk], K) for i in range(len(starts))]
    print(f"{len(size)} shards, {sum(size) / 1e6:.1f} MB, largest {max(size) / 1e3:.0f} KB ({time.time() - t0:.0f} s)", flush=True)
    # a prefix that more than two shards hold gets its best on one page
    keys = [r[0] for r in rows]
    heads, hsize = [], []

    def deeper(lo, hi, p):
        i = lo
        while i < hi:
            c = keys[i][len(p):len(p) + 1]
            if not c:
                i = bisect.bisect_right(keys, p, i, hi)
                continue
            q = p + c
            j = bisect.bisect_left(keys, q + "\uffff", i, hi)
            if j // chunk - i // chunk >= 2:
                best: dict = {}
                for r in heapq.nlargest(head * 2, rows[i:j], key=lambda r: r[2].score + (14 if r[0] == q else 0) - 12 * r[1]):
                    best.setdefault(id(r[2]), r)
                hsize.append(_write(out / "h" / f"{len(heads) // 100}" / f"{len(heads)}.json", list(best.values())[:head], K))
                heads.append(q)
                deeper(i, j, q)
            i = j

    deeper(0, len(rows), "")
    print(f"{len(heads)} first pages, {sum(hsize) / 1e6:.1f} MB", flush=True)
    best = sorted(recs, key=lambda x: (-x.top, -x.score))
    first = [x for x in best if x.top > 1][:260]
    first += [x for x in sorted(recs, key=lambda x: -x.score)[:420] if x not in first]
    top, short = [], {x.split("=")[0].strip() for x in ABBR.replace("\n", "").split(";")}
    for x in first:
        top.append((norm(x.name), 0, x))
        top += [(k, 0, x) for k in x.keys & short]
    a = _write(out / "top.json", top, K)
    names = list(dict.fromkeys(norm(x.name) for x in sorted(recs, key=lambda x: -x.score)[:40000] if latin(x.name) and len(x.name) > 3))[:25000]
    b = (out / "names.json").write_text(json.dumps(names, ensure_ascii=False, separators=(",", ":")))
    man = {"release": (raw / "release.txt").read_text().strip(), "places": len(recs), "keys": len(rows), "kinds": kinds, "starts": starts, "heads": heads, "regions": G.rows, "countries": G.lands}
    (out / "manifest.json").write_text(json.dumps(man, ensure_ascii=False, separators=(",", ":")))
    (out / "CREDITS.txt").write_text(CREDITS.format(release=man["release"]))
    print(f"top {a / 1e3:.0f} KB, names {b / 1e3:.0f} KB, manifest {(out / 'manifest.json').stat().st_size / 1e3:.0f} KB")
    total = [f.stat().st_size for f in out.rglob("*") if f.is_file()]
    print(f"{len(recs):,} places, {len(total):,} files, {sum(total) / 1e6:.1f} MB, {time.time() - t0:.0f} s")


CREDITS = """The place search is made from Overture Maps, release {release}: the divisions, base and places themes, and named buildings.

© OpenStreetMap contributors, Overture Maps Foundation.
Divisions, base and buildings: Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/
Parts of the divisions theme come from geoBoundaries (CC BY 4.0) and Esri Community Maps contributors (CC BY 4.0).
Places: CDLA Permissive 2.0 (Meta, Microsoft and others), https://cdla.dev/permissive-2-0/
Details of every source: https://docs.overturemaps.org/attribution/

Peaks, capes and airports are also matched with Natural Earth (public domain), https://www.naturalearthdata.com

The files in this folder are a derived database and stay under the ODbL.

Street addresses are not in these files. When asked for, they come from Photon (https://photon.komoot.io, by komoot),
which searches OpenStreetMap: © OpenStreetMap contributors, ODbL.
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="do", required=True)
    a = sub.add_parser("fetch")
    a.add_argument("--out", type=Path, required=True)
    a.add_argument("--types", nargs="*", default=list(SOURCES))
    a.add_argument("--release")
    b = sub.add_parser("bake")
    b.add_argument("--raw", type=Path, required=True)
    b.add_argument("--out", type=Path, required=True)
    b.add_argument("--villages", action="store_true", help="every village on the map, also those with nothing but a name (about 45 MB more)")
    o = ap.parse_args()
    if o.do == "fetch":
        fetch(o.out, o.types, o.release)
    else:
        bake(o.raw, o.out, o.villages)


if __name__ == "__main__":
    main()
