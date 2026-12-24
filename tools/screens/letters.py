"""What the boards say, drawn once as outlines, so that every visitor sees the same lettering whatever fonts they have.

    pip install fonttools skia-pathops
    python letters.py ../../viewer/public/screens/say

For each language one file: each line as its words, each word as the size of its box and the path in it, in hundredths of a letter's height (an
"em" is 200). The faces are open ones (SIL Open Font License, github.com/google/fonts); only the finished lettering is kept, not the fonts.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request
from pathlib import Path

import pathops
from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

CACHE = Path(os.environ.get("SCREENS_CACHE", Path.home() / ".cache/photocopy/screens"))
FONTS = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
EM = 200

# how each line is set: a plain and even hand, a heavy one, a wide one, an old one with fine and strong strokes, a tall and narrow one
HAND = dict(fly="even", fresh2="light", listen="heavy", look="wide", drive="light", bloom="fine", wake="fine", cold="tall", fresh="heavy", tonight="fine", hungry="heavy", show="fine", play="tall", soon="light", time="fine", sweet="fine",
            rest="even", wild="wide", shine="fine", breathe="light", ripe="heavy",
            run="tall", rail="fine", stay="fine", seat="wide", rise="light", moon="fine", cheers="fine", melt="fine", spin="heavy", yours="fine", again="fine", open="fine", away="wide", glow="light")
FACES = {
    "EN": dict(even=("jost/Jost[wght].ttf", 500, .04), light=("jost/Jost[wght].ttf", 300, .10), heavy=("archivo/Archivo[wdth,wght].ttf", 900, -.02), wide=("archivo/Archivo[wdth,wght].ttf", (800, 125), 0), fine=("bodonimoda/BodoniModa[opsz,wght].ttf", 500, .01), tall=("anton/Anton-Regular.ttf", 0, .01), sign=("archivo/Archivo[wdth,wght].ttf", 700, 0)),
    "JP": dict(even=("zenkakugothicnew/ZenKakuGothicNew-Medium.ttf", 0, .06), light=("zenkakugothicnew/ZenKakuGothicNew-Regular.ttf", 0, .14), heavy=("zenkakugothicnew/ZenKakuGothicNew-Black.ttf", 0, 0), wide=("zenkakugothicnew/ZenKakuGothicNew-Bold.ttf", 0, .12), fine=("zenoldmincho/ZenOldMincho-SemiBold.ttf", 0, .06),
               tall=("notosansjp/NotoSansJP[wght].ttf", 900, -.03), sign=("notosansjp/NotoSansJP[wght].ttf", 700, 0)),
    "KR": dict(even=("notosanskr/NotoSansKR[wght].ttf", 500, .02), light=("notosanskr/NotoSansKR[wght].ttf", 300, .06), heavy=("notosanskr/NotoSansKR[wght].ttf", 900, 0), wide=("notosanskr/NotoSansKR[wght].ttf", 800, .06), fine=("notoserifkr/NotoSerifKR[wght].ttf", 600, 0), tall=("notosanskr/NotoSansKR[wght].ttf", 900, -.03), sign=("notosanskr/NotoSansKR[wght].ttf", 700, 0)),
    "TH": dict(even=("kanit/Kanit-Medium.ttf", 0, 0), light=("kanit/Kanit-Light.ttf", 0, .02), heavy=("kanit/Kanit-Black.ttf", 0, 0), wide=("kanit/Kanit-Bold.ttf", 0, .02), fine=("kanit/Kanit-Regular.ttf", 0, .01), tall=("kanit/Kanit-ExtraBold.ttf", 0, 0), sign=("kanit/Kanit-SemiBold.ttf", 0, 0)),
}
for cc, d, serif in (("TW", "tc", "tc"), ("HK", "hk", "tc"), ("CN", "sc", "sc")):
    sans, song = f"notosans{d}/NotoSans{d.upper()}[wght].ttf", f"notoserif{serif}/NotoSerif{serif.upper()}[wght].ttf"
    FACES[cc] = dict(even=(sans, 500, .08), light=(sans, 300, .16), heavy=(sans, 900, 0), wide=(sans, 700, .12), fine=(song, 600, .08), tall=(sans, 900, -.03), sign=(sans, 700, 0))
FACES["ES"] = FACES["EN"]

SAY = {
    "EN": dict(fly="FLY AWAY", fresh2="NEW", listen="LISTEN", look="LOOK UP", drive="NIGHT DRIVE", bloom="Bloom", wake="Wake up slowly", cold="ICE COLD", fresh="FRESH", tonight="Tonight", hungry="HUNGRY?", show="The Last Train Home", play="PLAY ON", soon="COMING SOON", time="Take your time", sweet="Sweet things", rest="STAY IN",
               wild="GO FURTHER", shine="Forever", breathe="BREATHE", ripe="RIPE", run="RUN WILD", rail="Take the slow train", stay="Stay a while", seat="WINDOW SEAT", rise="RISE", moon="The Quiet Moon", cheers="Cheers", melt="One more scoop", spin="SIDE B", yours="For you", again="Your move", open="OPENING NIGHT", away="SOMEWHERE ELSE", glow="Glow",
               stand=["HOTEL", "PIZZA", "THEATRE", "GIFTS", "DELI", "PARKING", "CAMERAS", "TICKETS"]),
    "JP": dict(fly="旅に出よう", fresh2="新発売", listen="聴こう。", look="見上げて", drive="夜を、走る。", bloom="満開", wake="おはよう、珈琲。", cold="つめたい!", fresh="搾りたて", tonight="今夜限り", hungry="お腹すいた?", show="終電の歌", play="もう一試合", soon="近日登場", time="時を味わう", sweet="甘い時間", rest="ただいま。",
               wild="もっと、遠くへ", shine="永遠に", breathe="深呼吸", ripe="完熟", run="走れ!", rail="のんびり、 列車で。", stay="もう一泊", seat="窓側の席", rise="空へ", moon="静かな月", cheers="乾杯", melt="もう一つ、 いかが。", spin="B面", yours="あなたへ", again="次の一手", open="初日", away="知らない場所へ", glow="うるおい",
               stand=["居酒屋", "ラーメン", "カラオケ", "焼肉", "喫茶", "寿司", "薬局", "電気"]),
    "HK": dict(fly="出發", fresh2="新登場", listen="細聽", look="抬頭看", drive="夜車", bloom="花開", wake="早晨", cold="冰涼透心", fresh="鮮榨", tonight="今晚", hungry="肚餓未?", show="尾班車", play="開波", soon="即將登場", time="慢慢嚟", sweet="甜蜜時光", rest="返屋企", wild="行得更遠", shine="永恆", breathe="深呼吸", ripe="正當造",
               run="跑起來", rail="坐火車， 慢慢去", stay="住多晚", seat="窗口位", rise="升空", moon="靜月", cheers="飲杯", melt="再嚟一球", spin="B面", yours="送給你", again="到你喇", open="首演之夜", away="去第二度", glow="水潤",
               stand=["海鮮酒家", "茶餐廳", "珠寶金行", "藥房", "相機", "燒臘", "酒樓", "冰室"]),
    "TW": dict(fly="出發", fresh2="新上市", listen="聆聽", look="抬頭看", drive="夜行", bloom="花開", wake="早安", cold="冰涼", fresh="現榨", tonight="今晚", hungry="餓了嗎?", show="末班車", play="開踢", soon="即將登場", time="慢慢來", sweet="甜蜜時光", rest="回家", wild="走得更遠", shine="永恆", breathe="深呼吸", ripe="當季",
               run="跑起來", rail="搭火車， 慢慢去", stay="多住一晚", seat="靠窗座位", rise="升空", moon="靜月", cheers="乾杯", melt="再來一球", spin="B面", yours="送給你", again="換你了", open="首演之夜", away="去別的地方", glow="水潤",
               stand=["牛肉麵", "火鍋", "藥局", "電影院", "眼鏡", "滷味", "書店", "咖啡"]),
    "CN": dict(fly="出发", fresh2="新品", listen="聆听", look="抬头看", drive="夜行", bloom="花开", wake="早安", cold="冰爽", fresh="鲜榨", tonight="今晚", hungry="饿了吗?", show="末班车", play="开场", soon="即将登场", time="慢下来", sweet="甜蜜时光", rest="回家", wild="走得更远", shine="永恒", breathe="深呼吸", ripe="当季",
               run="跑起来", rail="坐火车， 慢慢去", stay="多住一晚", seat="靠窗座位", rise="升空", moon="静月", cheers="干杯", melt="再来一球", spin="B面", yours="送给你", again="该你了", open="首演之夜", away="去别处", glow="水润",
               stand=["火锅", "酒店", "药房", "小吃", "茶楼", "眼镜", "书店", "面馆"]),
    "KR": dict(fly="떠나요", fresh2="신상품", listen="들어봐요", look="위를 봐", drive="밤의 드라이브", bloom="활짝", wake="좋은 아침", cold="시원하게", fresh="신선한", tonight="오늘 밤", hungry="배고파요?", show="막차", play="한 판 더", soon="곧 공개", time="천천히", sweet="달콤하게", rest="집에서", wild="더 멀리", shine="영원히", breathe="숨 쉬어요", ripe="제철",
               run="달려라", rail="느리게, 기차로", stay="하루 더", seat="창가 자리", rise="하늘로", moon="고요한 달", cheers="건배", melt="한 스쿱 더", spin="B면", yours="당신에게", again="당신 차례", open="첫 공연", away="낯선 곳으로", glow="촉촉하게",
               stand=["노래방", "치킨", "카페", "약국", "서점", "냉면", "호텔", "안경"]),
    "TH": dict(fly="ออกเดินทาง", fresh2="ใหม่", listen="ฟัง", look="มองขึ้นไป", drive="ขับยามค่ำ", bloom="เบ่งบาน", wake="อรุณสวัสดิ์", cold="เย็นชื่นใจ", fresh="สดใหม่", tonight="คืนนี้", hungry="หิวไหม?", show="รถไฟเที่ยวสุดท้าย", play="เล่นต่อ", soon="เร็วๆ นี้", time="ช้าๆ", sweet="หวานใจ", rest="กลับบ้าน", wild="ไปให้ไกล",
               shine="ตลอดไป", breathe="หายใจ", ripe="สุกงอม", run="วิ่ง", rail="ไปรถไฟช้าๆ", stay="พักต่ออีกคืน", seat="ที่นั่งริมหน้าต่าง", rise="ลอยขึ้นไป", moon="จันทร์สงบ", cheers="ไชโย", melt="อีกสักลูก", spin="หน้า B", yours="เพื่อคุณ", again="ตาคุณแล้ว", open="รอบปฐมทัศน์", away="ที่ไหนสักแห่ง", glow="ผิวฉ่ำ",
               stand=["HOTEL", "MASSAGE", "GOLD", "SEAFOOD", "NOODLES", "TAILOR", "SPA", "BAR"]),
    "ES": dict(fly="VUELA", fresh2="NUEVO", listen="ESCUCHA", look="MIRA ARRIBA", drive="DE NOCHE", bloom="Florece", wake="Despierta", cold="BIEN FRÍO", fresh="FRESCO", tonight="Esta noche", hungry="¿HAMBRE?", show="El Último Tren", play="A JUGAR", soon="PRÓXIMAMENTE", time="Sin prisa", sweet="Algo dulce", rest="EN CASA", wild="MÁS LEJOS",
               shine="Para siempre", breathe="RESPIRA", ripe="DE TEMPORADA", run="CORRE", rail="Ve en tren", stay="Quédate", seat="VENTANILLA", rise="SUBE", moon="La Luna Callada", cheers="Salud", melt="Una bola más", spin="CARA B", yours="Para ti", again="Te toca", open="NOCHE DE ESTRENO", away="OTRO LUGAR", glow="Luz propia",
               stand=["TEATRO", "CAFÉ", "HOTEL", "PIZZA", "CINE", "LIBROS", "TANGO", "FARMACIA"]),
}
# the small print, the same everywhere: who it is from, and what it is
SMALL = dict(solenne="SOLENNE", solenne2="eau de parfum", verrane="Verrane", petalle="pétalle", ovelo="ovelo", ovelo2="the light one", murmur="murmur", meridia="MERIDIA AIR", farholt="FARHOLT", farholt2="tents and packs", halden="HALDEN", halden2="fully electric", aldren="ALDREN", aldren2="watchmakers", clou="Maison Clou",
             elmhus="elmhus", volanta="VOLANTA", kohaku="kohaku iced tea", yuza="YUZA", yuza2="sparkling citrus", grove="The Grove Market", lumen="LUMEN HALL", lumen2="nightly at eight", brack="BRACK & LOWE", brack2="eyewear", pines="Hollow Pines Lodge", tidewater="Tidewater Radio  98.1",
             vallonia="VALLONIA RAIL", marenza="The Marenza", marenza2="rooms by the sea", patty="Patty Lane", orsavelle="ORSAVELLE", petalle2="face serum", film="in cinemas this winter", belorme="Belorme", frostwick="frostwick", tidewater2="Tidewater Records", marlow="Marlow & Stem", rook="ROOK & LANTERN", rook2="board games", hallowick="concert pianos")
HANDS = dict(solenne="light", solenne2="light", verrane="fine", petalle="light", ovelo="even", ovelo2="light", murmur="heavy", meridia="even", farholt="wide", farholt2="light", halden="wide", halden2="light", aldren="even", aldren2="light", clou="fine", elmhus="heavy", volanta="wide", kohaku="even", yuza="tall", yuza2="even",
             grove="even", lumen="even", lumen2="light", brack="wide", brack2="light", pines="even", tidewater="even",
             vallonia="wide", marenza="fine", marenza2="light", patty="heavy", orsavelle="light", petalle2="light", film="light", belorme="fine", frostwick="heavy", tidewater2="even", marlow="fine", rook="wide", rook2="light", hallowick="light")

_held: dict = {}


def face(path: str, weight):
    if (path, weight) not in _held:
        to = CACHE / "fonts" / path.split("/")[-1].replace("[", "_").replace("]", "")
        if not to.exists():
            to.parent.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(FONTS + path.replace("[", "%5B").replace("]", "%5D").replace(",", "%2C"), to)
        f = TTFont(to)
        few = Subsetter(Options(layout_features=["kern"]))
        few.populate(unicodes=[ord(c) for d in SAY.values() for v in d.values() for c in "".join(v)] + [ord(c) for v in SMALL.values() for c in v] + [ord("｜")])
        few.subset(f)
        if "fvar" in f:
            axes = {a.axisTag: a.defaultValue for a in f["fvar"].axes}
            axes["wght"] = weight[0] if isinstance(weight, tuple) else weight
            if "wdth" in axes:
                axes["wdth"] = weight[1] if isinstance(weight, tuple) else 100
            if "opsz" in axes:
                axes["opsz"] = 28
            f = instantiateVariableFont(f, axes)
        _held[path, weight] = f
    return _held[path, weight]


def outline(text: str, how) -> list:
    """[width, height, path, how far its top is above the line it stands on] of the ink of a word."""
    path, weight, track = how
    f = face(path, weight)
    glyphs, cmap, k = f.getGlyphSet(), f.getBestCmap(), EM / f["head"].unitsPerEm
    kern = _kerning(f)
    rec, x, was, over = [], 0.0, None, None
    for c in text:
        g = cmap.get(ord(c))
        if g is None:
            raise SystemExit(f"{path} has no {c!r}")
        x += kern(was, g) * k if was and "space" not in (was, g) else 0
        up = 0.0  # a Thai tone mark stands on the vowel sign above its letter, not in it
        if over is not None and "\u0e48" <= c <= "\u0e4c":
            mark = BoundsPen(glyphs)
            glyphs[g].draw(mark)
            up = over + .035 * EM - mark.bounds[1] * k
        if c in "\u0e31\u0e34\u0e35\u0e36\u0e37\u0e47\u0e4d":
            sign = BoundsPen(glyphs)
            glyphs[g].draw(sign)
            over = sign.bounds[3] * k
        else:
            over = None
        whole = pathops.Path()  # strokes that lie over each other become one: a tube of neon runs round the letter, not through it
        glyphs[g].draw(TransformPen(whole.getPen(glyphSet=glyphs), Transform(k, 0, 0, -k, x, -up)))
        whole.simplify(fix_winding=True)
        pen = RecordingPen()
        whole.draw(pen)
        rec += pen.value
        x += glyphs[g].width * k + track * EM * (2 if c == " " else 1) + (.09 * EM if c == " " else 0)  # a wide-set word needs a wider gap after it
        was = g
    b = BoundsPen(None)
    for op, a in rec:
        getattr(b, op)(*a)
    x0, y0, x1, y1 = b.bounds
    return [round(x1 - x0), round(y1 - y0), written(rec, x0, y0), round(-y0)]


def _kerning(f):
    """Pairs set closer, out of the font's own table."""
    pairs = []
    if "GPOS" in f and f["GPOS"].table.LookupList:
        idx = {i for r in f["GPOS"].table.FeatureList.FeatureRecord if r.FeatureTag == "kern" for i in r.Feature.LookupListIndex}
        for i in idx:
            for s in f["GPOS"].table.LookupList.Lookup[i].SubTable:
                s = getattr(s, "ExtSubTable", s)
                if s.LookupType == 2:
                    pairs.append((s, set(s.Coverage.glyphs)))

    def at(a, b):
        for s, cover in pairs:
            if a not in cover:
                continue
            if s.Format == 1:
                for r in s.PairSet[s.Coverage.glyphs.index(a)].PairValueRecord:
                    if r.SecondGlyph == b:
                        return (r.Value1.XAdvance or 0) if r.Value1 and hasattr(r.Value1, "XAdvance") else 0
            else:
                v = s.Class1Record[s.ClassDef1.classDefs.get(a, 0)].Class2Record[s.ClassDef2.classDefs.get(b, 0)].Value1
                if v and getattr(v, "XAdvance", 0):
                    return v.XAdvance
        return 0
    return at


def written(rec, x0: float, y0: float) -> str:
    """As a path of whole numbers, each point from the one before."""
    out, at = [], (0, 0)

    def rel(p):
        q = (round(p[0] - x0), round(p[1] - y0))
        d = (q[0] - at[0], q[1] - at[1])
        return q, d
    def put(op, ds):
        s = op
        for i, n in enumerate(v for d in ds for v in d):
            s += ("" if i == 0 or n < 0 else " ") + str(n)
        out.append(s)
    for op, a in rec:
        if op == "closePath" or op == "endPath":
            out.append("z")
            at = start
        elif op in ("moveTo", "lineTo"):
            q, d = rel(a[0])
            if op == "moveTo":
                put("m", [d])
                start = q
            elif d != (0, 0):
                put("l", [d])
            at = q
        elif op == "curveTo":
            ps = [rel(p) for p in a]
            put("c", [d for _, d in ps])
            at = ps[-1][0]
        elif op == "qCurveTo":
            pts = list(a)
            if pts[-1] is None:  # a ring without a corner: begin half way between its last point and its first
                pts = pts[:-1]
                m = ((pts[-1][0] + pts[0][0]) / 2, (pts[-1][1] + pts[0][1]) / 2)
                q, d = rel(m)
                put("m", [d])
                at = start = q
                pts.append(m)
            for i in range(len(pts) - 1):
                c = pts[i]
                e = pts[-1] if i == len(pts) - 2 else ((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2)
                (_, dc), (qe, de) = rel(c), rel(e)
                put("q", [dc, de])
                at = qe
    return "".join(out)


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for cc, say in SAY.items():
        F = FACES[cc]
        d = {k: [outline(w, F[HAND[k]]) for w in v.split(" ")] for k, v in say.items() if k != "stand"}
        d["stand"] = [[outline("｜" if c == "ー" else c, F["sign"]) for c in s] for s in say["stand"]]
        (out / f"{cc.lower()}.json").write_text(json.dumps(d, separators=(",", ":")))
    small = {k: outline(v, FACES["EN"][HANDS[k]]) for k, v in SMALL.items()}
    (out / "small.json").write_text(json.dumps(small, separators=(",", ":")))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
