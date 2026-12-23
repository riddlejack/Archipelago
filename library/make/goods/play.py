"""A toy shop: bears, blocks, a wooden train, boats, tops, tin robots, dolls, and boxes with more of them."""

from __future__ import annotations

import colorsys
import math

import numpy as np
from PIL import Image, ImageDraw

import kit
from figures import cord, woven
from garden import GOLDEN, one
from kit import ball, block, lathe, mesh, stuff
from prints import font
from stage import Thing, haven, paint, printed
from things import book, card, packet, planks, shelving, stock

PI = math.pi
GAY = [(.62, .035, .025), (.02, .13, .42), (.78, .42, .02), (.04, .27, .10), (.76, .22, .02), (.10, .36, .44), (.66, .20, .26), (.70, .66, .56)]


def wood(k: int):
    """Painted beech."""
    return paint(f"gay{k % 8}", GAY[k % 8], .28, coat=.5)


def beech():
    return planks("beech", (.62, .42, .22), .4)


def _srgb8(c):
    c = np.asarray(c, float)
    return tuple(int(255 * (12.92 * v if v < .0031308 else 1.055 * v ** (1 / 2.4) - .055)) for v in c)


def fur(k: int):
    c = [(.30, .13, .040), (.52, .32, .13), (.66, .56, .42), (.10, .045, .020), (.50, .30, .30), (.33, .34, .36)][k % 6]
    from stage import _mats
    if f"fur{k % 6}" not in _mats:
        m = paint(f"fur{k % 6}", c, .95, sheen=.8)
        kit.grain(m, 260, 1.0, .006, 6)
    return _mats[f"fur{k % 6}"]


def bear(rng, k: int = 0, h: float = .30) -> Thing:
    """Sitting, arms and feet toward the street."""
    s, m = h / .30, fur(k)
    pale, dark = fur(2 if k % 6 != 2 else 1), paint("button", (.012, .010, .010), .12, coat=1)
    b = lambda r, at, sc=(1, 1, 1), q=m, n=28: ball("b", r * s, q, [v * s for v in at], sc, n)
    parts = [b(.068, (0, .01, .075), (1, .88, 1.12)), b(.058, (0, -.004, .205), (1.08, .96, .96)), b(.026, (0, -.056, .190), (1.15, .85, .85), pale), b(.0085, (0, -.080, .197), (1.3, .7, .9), dark, 16)]
    for sd in (-1, 1):
        parts += [b(.022, (sd * .048, .004, .252), (1, .55, 1)), b(.014, (sd * .049, -.008, .252), (1, .4, 1), pale), b(.0062, (sd * .022, -.056, .216), (1, .7, 1), dark, 14)]
        arm, leg = b(.024, (sd * .076, -.030, .112), (.9, 1.0, 2.1)), b(.031, (sd * .050, -.080, .034), (.95, 2.0, .98))
        arm.rotation_euler, leg.rotation_euler = (math.radians(52), 0, math.radians(sd * 24)), (0, 0, math.radians(sd * 16))
        parts += [arm, leg, b(.021, (sd * .067, -.138, .036), (1, .28, 1), pale)]
    c = paint(f"bow{k % 3}", ((.42, .02, .03), (.03, .10, .32), (.05, .22, .10))[k % 3], .45, sheen=.4)
    parts.append(cord([(math.cos(a) * .046 * s, (.002 + math.sin(a) * .042) * s, .152 * s) for a in np.linspace(0, 2 * PI, 25)], .0055 * s, c))
    for sd in (-1, 1):
        parts.append(ball("loop", .014 * s, c, (sd * .017 * s, -.050 * s, .150 * s), (1.2, .4, .75), 16))
    return one(*parts, name="bear")


def _letter(ch: str, ink, n: int = 128) -> np.ndarray:
    im = Image.new("RGB", (n, n), _srgb8((.66, .48, .28)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((n * .07, n * .07, n * .93, n * .93), n * .08, outline=_srgb8(ink), width=int(n * .055))
    d.text((n / 2, n / 2), ch, font=font("fat", 0, int(n * .62)), fill=_srgb8(ink), anchor="mm")
    return np.asarray(im, np.float32) / 255


def cube(rng, ch: str, k: int, a: float = .055) -> Thing:
    parts = [block("cube", (a, a, a), beech(), .003, (0, 0, a / 2), 2)]
    q, e = a / 2 - .002, a / 2 + .0003
    for j, (u, v) in enumerate((((1, 0, 0), (0, 0, 1)), ((0, 1, 0), (0, 0, 1)), ((1, 0, 0), (0, 1, 0)), ((0, -1, 0), (0, 0, 1)))):
        out = np.cross(u, v)
        c = np.array([0, 0, a / 2]) + out * e
        p = [c - np.multiply(u, q) - np.multiply(v, q), c + np.multiply(u, q) - np.multiply(v, q), c + np.multiply(u, q) + np.multiply(v, q), c - np.multiply(u, q) + np.multiply(v, q)]
        parts.append(mesh("letter", p, [(0, 1, 2, 3)], printed(_letter(ch if j == 0 else "ABCDEKMRSTX258"[int(rng.integers(14))], GAY[(k + j) % 6]), .4, coat=.3), False, [(0, 0), (1, 0), (1, 1), (0, 1)]))
    return one(*parts, name="cube")


def wheel(x, y, r, m, w: float = .012):
    o = lathe("wheel", [(0, -w / 2), (r * .3, -w / 2), (r * .32, -w / 2 - .002), (r * .92, -w / 2), (r, -w / 4), (r, w / 4), (r * .92, w / 2), (0, w / 2)], m, 36)
    o.rotation_euler, o.location = (PI / 2, 0, 0), (x, y, r)
    pin = ball("pin", r * .26, beech(), (x, y - w / 2 * (1 if y < 0 else -1), r), (1, .5, 1), 14)
    return [o, pin]


def profile(name, pts, d: float, mat, edge: float = .004):
    """A side cut out of a board."""
    k = len(pts)
    v = [(x, y, z) for y in (-d / 2, d / 2) for x, z in pts]
    o = mesh(name, v, [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [((i + 1) % k, i, i + k, (i + 1) % k + k) for i in range(k)], mat, False)
    b = o.modifiers.new("b", "BEVEL")
    b.width, b.segments = edge, 3
    return o


def engine(k: int = 0) -> Thing:
    body, trim = wood(k), wood(k + 2)
    parts = [block("frame", (.20, .058, .016), beech(), .003, (0, 0, .034)), block("cab", (.058, .056, .080), body, .004, (.066, 0, .082)), block("roof", (.074, .068, .009), trim, .003, (.066, 0, .126)), block("pane", (.030, .058, .026), paint("dark", (.03, .025, .02), .5), .002, (.066, 0, .098))]
    b = lathe("boiler", [(0, 0), (.026, 0), (.026, .128), (0, .128)], body, 40, round_=.003)
    b.rotation_euler, b.location = (0, PI / 2, 0), (-.092, 0, .068)
    parts += [b, lathe("funnel", [(0, 0), (.008, 0), (.008, .028), (.014, .044), (.014, .048), (0, .048)], trim, 28), ball("dome", .012, paint("brass", (.55, .38, .13), .3, metal=1), (-.012, 0, .095), n=20), ball("lamp", .009, wood(2), (-.094, 0, .070), (.6, 1, 1), 16)]
    parts[-3].location = (-.064, 0, .090)
    for x, r in ((-.066, .020), (-.018, .020), (.058, .027)):
        for y in (-.034, .034):
            parts += wheel(x, y, r, wood(k + 1))
    return one(*parts, name="engine")


def wagon(rng, k: int, load: str) -> Thing:
    parts = [block("frame", (.13, .056, .014), beech(), .003, (0, 0, .032))]
    for x in (-.042, .042):
        for y in (-.032, .032):
            parts += wheel(x, y, .018, wood(k + 1))
    if load == "blocks":
        for i in range(3):
            parts.append(block("b", (.034, .034, .034), wood(k + i), .002, ((i - 1) * .038, 0, .056)))
        parts.append(ball("d", .018, wood(k + 4), (-.018, 0, .090), n=20))
    elif load == "logs":
        for i, (y, z) in enumerate(((-.016, .050), (.016, .050), (0, .077))):
            o = lathe("log", [(0, 0), (.014, 0), (.014, .11), (0, .11)], beech(), 20)
            o.rotation_euler, o.location = (0, PI / 2, 0), (-.055, y, z)
            parts.append(o)
    else:
        parts += [block("side", (.12, .054, .044), wood(k), .003, (0, 0, .062)), block("roof", (.13, .062, .010), wood(k + 2), .004, (0, 0, .090))]
    return one(*parts, name="wagon")


def car(k: int = 0, kind: int = 0) -> Thing:
    p = [[(-.075, .016), (.075, .016), (.078, .038), (.052, .045), (.030, .072), (-.030, .072), (-.050, .046), (-.078, .042)], [(-.085, .016), (.085, .016), (.085, .044), (.040, .044), (.040, .082), (-.010, .082), (-.022, .050), (-.085, .046)], [(-.080, .016), (.080, .016), (.080, .092), (-.072, .092), (-.080, .070)]][kind % 3]
    parts = [profile("car", p, .058, wood(k), .005)]
    for x, w in {0: ((-.014, .022), (.014, .020)), 1: ((.014, .030),), 2: ((-.050, .026), (-.018, .026), (.014, .026), (.046, .026))}[kind % 3]:
        parts.append(block("pane", (w, .0595, .018), paint("pane pale", (.60, .66, .66), .15, coat=.8), .002, (x, 0, {0: .056, 1: .064, 2: .070}[kind % 3])))
    for x in (-.046, .046):
        for y in (-.034, .034):
            parts += wheel(x, y, .018, wood(k + 7 if k % 8 else 2))
    return one(*parts, name="car")


def striped(r: float, k: int = 0, n: int = 6) -> Thing:
    im = np.empty((32, 384, 3), np.float32)
    for i in range(384):
        c = GAY[(k + (i * n // 384)) % 5] if (i * n // 384) % 2 == 0 else (.74, .72, .66)
        im[:, i] = np.array(_srgb8(c)) / 255
    im[:2], im[-2:] = np.array(_srgb8(GAY[(k + 1) % 5])) / 255, np.array(_srgb8(GAY[(k + 1) % 5])) / 255
    o = ball("ball", r, printed(im, .22, coat=.7), (0, 0, 0), n=56)
    o.rotation_euler = (math.radians(28), math.radians(20), 0)
    o.location = (0, 0, r)
    return one(o, name="ball")


def top(k: int = 0, r: float = .055) -> Thing:
    prof = [(0, 0), (.004, .004), (.012, .022), (r * .8, .050), (r, .064), (r * .96, .074), (r * .5, .092), (.009, .104)]
    parts = [lathe("top", [prof[i], *[(np.interp(t, [0, 1], [prof[i][0], prof[i + 1][0]]), np.interp(t, [0, 1], [prof[i][1], prof[i + 1][1]])) for t in (.33, .66)], prof[i + 1]], wood(k + i), 56) for i in range(len(prof) - 1)]
    parts += [lathe("rod", [(0, .10), (.0035, .10), (.0035, .145), (0, .145)], paint("steel", (.55, .55, .56), .3, metal=1), 12), ball("knob", .010, wood(k), (0, 0, .150), n=18)]
    return one(*parts, name="top")


def rings(k: int = 0) -> Thing:
    a = np.linspace(0, 2 * PI, 21)[:-1]
    parts = [lathe("foot", [(0, 0), (.062, 0), (.062, .012), (0, .012)], beech(), 48, round_=.004), ball("cap", .020, wood(k), (0, 0, .150), n=24)]
    for i in range(6):
        R, z = .042 - i * .0045, .024 + i * .0195
        parts.append(lathe("ring", [(R * .62 + math.cos(q) * .0165 * (1 - i * .03), z + math.sin(q) * .0100) for q in a], wood((0, 4, 2, 3, 1, 6)[i] + k), 44, close=True))
    return one(*parts, name="rings")


def boat(rng, k: int = 0, h: float = .34) -> Thing:
    L = h * .72
    t = np.linspace(-1, 1, 30)
    v, f = [], []
    for s in t:
        w, d = L * .15 * (1 - abs(s) ** 2.4) + .001, L * .15 * (1 - .35 * abs(s) ** 3)
        for q in np.linspace(0, PI, 13):
            v.append((s * L / 2 * (1 + .05 * (1 - math.sin(q))), -math.cos(q) * w, L * .20 + .012 * s * s - math.sin(q) ** .7 * d))
    f = [(j * 13 + i, j * 13 + i + 1, (j + 1) * 13 + i + 1, (j + 1) * 13 + i) for j in range(29) for i in range(12)]
    deck = [(j * 13, (j + 1) * 13, (j + 1) * 13 + 12, j * 13 + 12) for j in range(29)]
    z0 = L * .20
    parts = [mesh("hull", v, f, wood(k)), mesh("deck", v, deck, beech(), False), lathe("mast", [(0, z0 - .01), (.004, z0 - .01), (.003, h), (0, h)], beech(), 12), block("keel", (L * .5, .008, .03), wood(k + 1), .002, (0, 0, .020)), block("cradle", (L * .34, .07, .010), beech(), .002, (0, 0, .005)), block("cradle", (.010, .07, .05), beech(), .002, (-L * .15, 0, .025)), block("cradle", (.010, .07, .05), beech(), .002, (L * .15, 0, .025))]
    cloth = paint("sail", (.70, .67, .58), .85, sheen=.3)
    for tri in (((.008, z0 + .02), (L * .46, z0 + .025), (.006, h * .97)), ((-.008, z0 + .02), (-L * .44, z0 + .03), (-.006, h * .86))):
        a, b, c = (np.array(p) for p in tri)
        parts.append(kit.sheet("sail", lambda u, w, a=a, b=b, c=c: ((a[0] + (b[0] - a[0]) * u) * (1 - w) + c[0] * w, -.030 * np.sin(PI * u) * np.sin(PI * w ** .7) * (1 - w), (a[1] + (b[1] - a[1]) * u) * (1 - w) + c[1] * w), 14, 18, cloth))
    parts.append(mesh("flag", [(0, 0, h), (.030, -.004, h - .008), (0, 0, h - .016)], [(0, 1, 2)], wood(k), False))
    return one(*parts, name="boat")


def robot(k: int = 0, h: float = .20) -> Thing:
    s = h / .20
    tin_, trim = paint(f"tinplate{k % 3}", ((.40, .44, .47), (.50, .06, .04), (.05, .20, .30))[k % 3], .28, metal=.55, coat=.5), paint("steel", (.55, .55, .56), .3, metal=1)
    B = lambda w, d, t, at, m=tin_, r=.003: block("b", (w * s, d * s, t * s), m, r * s, [v * s for v in at], 3)
    parts = [B(.076, .046, .072, (0, 0, .086)), B(.050, .042, .042, (0, 0, .150)), B(.050, .003, .040, (0, -.024, .090), wood(2)), B(.020, .012, .010, (0, 0, .126), trim)]
    for sd in (-1, 1):
        parts += [B(.024, .034, .048, (sd * .021, 0, .026)), B(.030, .052, .012, (sd * .021, -.005, .006), trim), B(.016, .022, .060, (sd * .050, 0, .088)), B(.014, .020, .014, (sd * .050, 0, .050), trim),
                  ball("eye", .0075 * s, wood(2 if k % 3 else 0), [v * s for v in (sd * .012, -.022, .156)], (1, .6, 1), 16), ball("ear", .008 * s, trim, [v * s for v in (sd * .027, 0, .152)], (.6, 1, 1), 14)]
        for z in (.106, .094, .082):
            parts.append(ball("knob", .0042 * s, wood(sd + 1 + int(z * 500) % 3), [v * s for v in (sd * .012, -.026, z)], (1, .5, 1), 12))
    parts += [B(.028, .003, .005, (0, -.0215, .139), paint("dark", (.03, .025, .02), .5), .001), lathe("wire", [(0, .170 * s), (.0015 * s, .170 * s), (.0015 * s, .195 * s), (0, .195 * s)], trim, 10), ball("tip", .005 * s, wood(0), (0, 0, .197 * s), n=14)]
    return one(*parts, name="robot")


def drum(k: int = 0, r: float = .075, h: float = .10) -> Thing:
    parts = [lathe("shell", [(r, .008), (r, h - .008)], wood(k), 56), lathe("skin", [(0, h - .002), (r * .98, h - .002)], paint("drumhead", (.72, .68, .58), .6), 56)]
    for z in (.008, h - .008):
        parts.append(lathe("hoop", [(r, z - .009), (r + .005, z - .009), (r + .005, z + .009), (r, z + .009)], wood(k + 2), 56, close=True))
    p = [(math.cos(q) * (r + .003), math.sin(q) * (r + .003), .018 if i % 2 else h - .018) for i, q in enumerate(np.linspace(0, 2 * PI, 25))]
    for a, b in zip(p, p[1:]):
        parts.append(cord([a, b], .0014, paint("string", (.62, .55, .42), .9), res=2))
    for sd in (-1, 1):
        o = lathe("stick", [(0, 0), (.0035, 0), (.0030, .15), (.007, .155), (.007, .165), (0, .170)], beech(), 12)
        o.rotation_euler, o.location = (PI / 2, 0, sd * .35), (sd * .02, .07, h + .006)
        parts.append(o)
    return one(*parts, name="drum")


def xylophone() -> Thing:
    parts = []
    for sd in (-1, 1):
        o = block("rail", (.26, .012, .016), beech(), .002, (0, sd * .040, .010))
        o.rotation_euler = (0, 0, sd * -.10)
        parts.append(o)
    for i in range(8):
        parts.append(block("bar", (.025, .135 - i * .010, .007), wood((0, 4, 2, 3, 5, 1, 6, 0)[i]), .002, (-.112 + i * .032, 0, .0225)))
    t = one(*parts, name="xylophone").put(0, 0, .03, (32, 0, 0))
    return Thing(t, block("prop", (.18, .010, .10), beech(), .002, (0, .05, .05)), name="xylophone")


def rag_doll(rng, k: int = 0, h: float = .34) -> Thing:
    """Sitting, two buttons for eyes, wool for hair."""
    s = h / .34
    skin, hair = paint(f"cloth skin{k % 3}", ((.60, .36, .24), (.24, .11, .055), (.42, .22, .12))[k % 3], .9, sheen=.4), paint(f"wool{k % 3}", ((.42, .10, .02), (.03, .018, .012), (.50, .32, .08))[k % 3], .95, sheen=.5)
    frock, dark = woven(rng, ("flower", "gingham", "dot")[k % 3], None, .09), paint("button", (.012, .010, .010), .12, coat=1)
    V = lambda *a: [v * s for v in a]
    n = kit.noise2(k + 5, 10, 1, 3)
    a = np.linspace(0, 2 * PI, 61)
    z = np.linspace(0, 1, 16)
    sk = [(math.cos(q) * (.036 + .062 * (1 - t) ** 1.1 * (1 + .07 * math.sin(q * 9 + n(t, 0)))) * s, math.sin(q) * (.030 + .055 * (1 - t) ** 1.1 * (1 + .07 * math.sin(q * 9))) * s, (.012 + t * .155) * s) for t in z for q in a]
    parts = [mesh("frock", sk, [(j * 61 + i, j * 61 + i + 1, (j + 1) * 61 + i + 1, (j + 1) * 61 + i) for j in range(15) for i in range(60)], frock, True, [(q * .07, t * .16) for t in z for q in a]),
             ball("bust", .038 * s, frock, V(0, 0, .160), (1, .85, .8), 28), ball("head", .046 * s, skin, V(0, -.004, .232), (1, .92, 1.02), 36)]
    for sd in (-1, 1):
        parts += [cord([V(sd * .030, 0, .170), V(sd * .062, -.020, .130), V(sd * .060, -.055, .092)], .0125 * s, frock), ball("hand", .015 * s, skin, V(sd * .059, -.062, .086), n=18),
                  cord([V(sd * .030, -.050, .024), V(sd * .036, -.10, .020), V(sd * .042, -.150, .018)], .0135 * s, woven(rng, "stripe", (.0, .7, .55), .06)), ball("shoe", .019 * s, wood(0), V(sd * .043, -.165, .024), (.9, 1, 1.25), 18),
                  ball("eye", .0052 * s, dark, V(sd * .016, -.0445, .238), (1, .5, 1), 14)]
    parts.append(cord([V(-.012, -.0445, .218), V(0, -.0465, .213), V(.012, -.0445, .218)], .0011 * s, paint("thread", (.45, .02, .03), .7)))
    for i in range(70):  # strands from the crown down both sides
        t = (i / 69 - .5) * 2
        y0 = .030 * math.sin(i * GOLDEN)
        for sd in (-1, 1):
            parts.append(cord([V(0, y0 - .018 * (1 - abs(t)), .281), V(sd * .034, y0, .268), V(sd * .050, y0 * 1.1 + .004, .236), V(sd * (.050 + .008 * abs(t)), y0 * .8 + .004, .196 - .02 * abs(t))], .0030 * s, hair, res=2)) if i % 2 == 0 else None
    return one(*parts, name="doll")


def dolls_house(k: int = 0) -> Thing:
    w, d, h = .40, .20, .30
    wall, white, dark = paint(f"house{k}", ((.62, .50, .40), (.40, .52, .54))[k % 2], .5, coat=.2), paint("house white", (.74, .72, .66), .4, coat=.3), paint("room", (.10, .075, .05), .6)
    parts = [block("wall", (w, d, h), wall, .003, (0, 0, h / 2 + .012)), block("foot", (w + .03, d + .05, .012), wood(3), .002, (0, -.005, .006))]
    roof = profile("roof", [(-w / 2 - .025, h + .010), (w / 2 + .025, h + .010), (w / 2 - .06, h + .125), (-w / 2 + .06, h + .125)], d + .04, wood(0), .003)
    parts += [roof, block("chimney", (.035, .035, .07), wall, .002, (.10, .02, h + .15)), block("cap", (.045, .045, .010), white, .002, (.10, .02, h + .188))]
    for z in (.080, .222):
        for x in (-.135, -.0, .135):
            if z < .1 and x == 0:
                parts += [block("door", (.058, .008, .105), wood(1), .002, (0, -d / 2 - .002, .066)), block("frame", (.074, .005, .118), white, .002, (0, -d / 2 - .001, .070)), ball("knob", .004, paint("brass", (.55, .38, .13), .3, metal=1), (.020, -d / 2 - .009, .062), n=12)]
                continue
            parts += [block("frame", (.074, .006, .080), white, .002, (x, -d / 2 - .001, z)), block("pane", (.060, .004, .066), dark, 0, (x, -d / 2 - .0035, z)), block("bar", (.004, .004, .066), white, 0, (x, -d / 2 - .0050, z)), block("bar", (.060, .004, .004), white, 0, (x, -d / 2 - .0050, z)),
                      block("curtain", (.012, .003, .062), paint(f"curtain{k}", GAY[(k * 3) % 5 + 1], .8), 0, (x - .022, -d / 2 - .0046, z)), block("curtain", (.012, .003, .062), paint(f"curtain{k}", GAY[1], .8), 0, (x + .022, -d / 2 - .0046, z))]
    return one(*parts, name="house")


def horse(k: int = 0, h: float = .46) -> Thing:
    """On rockers, cut from a board and painted."""
    s = h / .46
    body = paint(f"dapple{k % 2}", ((.62, .58, .50), (.28, .12, .045))[k % 2], .35, coat=.4)
    P = lambda pts: [(x * s, z * s) for x, z in pts]
    side = [(-.215, .445), (-.235, .405), (-.225, .385), (-.185, .390), (-.150, .365), (-.135, .285), (-.125, .245), (-.185, .085), (-.150, .080), (-.075, .215), (.070, .215), (.140, .080), (.175, .085), (.130, .245), (.150, .300), (.110, .330), (.020, .318), (-.050, .325), (-.090, .400), (-.120, .450), (-.150, .465), (-.165, .455)]
    parts = [profile("horse", P(side[::-1]), .050 * s, body, .012 * s)]
    mane = paint(f"mane{k % 2}", ((.10, .06, .04), (.60, .50, .34))[k % 2], .95, sheen=.5)
    for i in range(26):
        t = i / 25
        x, z = -.135 + .085 * t, .462 - .130 * t
        for y in (-.012, .012):
            parts.append(cord([(x * s, y * s, z * s), ((x + .020) * s, y * 2 * s, (z + .002) * s), ((x + .034) * s, y * 2.6 * s, (z - .050) * s)], .0045 * s, mane, res=2))
    for i in range(14):
        y = (i - 6.5) * .002
        parts.append(cord([(.145 * s, y * s, .300 * s), (.190 * s, y * 1.6 * s, .285 * s), (.205 * s, y * 2.6 * s, .190 * s)], .0045 * s, mane, res=2))
    saddle = wood(0 + k)
    parts += [block("saddle", (.105 * s, .066 * s, .022 * s), saddle, .008 * s, (.020 * s, 0, .328 * s)), block("girth", (.018 * s, .056 * s, .122 * s), saddle, .003, (.020 * s, 0, .266 * s))]
    for sd in (-1, 1):
        parts.append(ball("eye", .006 * s, paint("button", (.012, .010, .010), .12, coat=1), (-.185 * s, sd * .026 * s, .425 * s), n=14))
        arc = [(-.27 + .54 * t, .012 + .30 * (2 * t - 1) ** 2 * .24) for t in np.linspace(0, 1, 15)]
        low = [(x, z + .024) for x, z in arc[::-1]]
        o = profile("rocker", P(arc + low), .016 * s, wood(1 + k), .002)
        o.location = (0, sd * .055 * s, 0)
        parts.append(o)
    for x in (-.165, .155):
        parts.append(block("bar", (.03 * s, .13 * s, .016 * s), wood(1 + k), .002, (x * s, 0, .080 * s)))
    return one(*parts, name="horse")


def _boxes(rng, n: int = 9):
    return [packet(rng, float(rng.uniform(.17, .32)), float(rng.uniform(.13, .25)), float(rng.uniform(.05, .09)), "gift") for _ in range(n)]


def _things(rng):
    w = "PLAYTOMSUNBC"
    return dict(bears=[bear(rng, k, h) for k, h in ((0, .30), (1, .24), (2, .27), (4, .20), (5, .25))], cubes=[cube(rng, c, i) for i, c in enumerate(w)], cars=[car(k, k) for k in range(6)], balls=[striped(.075, 0), striped(.055, 2, 8), striped(.10, 1)], tops=[top(0), top(2, .048)], rings=[rings(0), rings(2)],
                boats=[boat(rng, 0), boat(rng, 1, .27)], robots=[robot(0), robot(1, .23), robot(2, .17)], drums=[drum(0), drum(1, .06, .08)], dolls=[rag_doll(rng, k) for k in range(3)], xylo=[xylophone()])


def toys_low(S):
    """A wooden train goes by in front of blocks, tops and small things."""
    S.floor()
    rng, W = S.rng, S.wide
    t = _things(rng)
    rail = beech()
    for x in np.arange(-W / 2 + .05, W / 2, .10):
        block("sleeper", (.030, .10, .006), rail, .001, (float(x), .085, .003))
    for y in (.052, .118):
        block("rail", (W, .008, .008), rail, 0, (0, y, .010))
    x = -.98
    for k in range(2):
        engine(k).put(x, .085, .013)
        for i, load in enumerate(("blocks", "logs", "van", "blocks")):
            wagon(rng, k + i, load).put(x + .185 + i * .152, .085, .013)
        x += 1.16
    up = .085  # behind the train, a step
    block("step", (W, .22, up), paint("step blue", (.035, .10, .17), .5, coat=.2), .003, (0, .275, up / 2))
    for i, c in enumerate("TOYS PLAY"):  # blocks spell it, others pile on them
        if c != " ":
            cube(rng, c, i).put(-.62 + i * .062 + (.10 if i > 4 else 0), .235, up, float(rng.normal(0, 5)))
    for i in range(5):
        t["cubes"][i * 2].put(-.60 + i * .115, .245, up + .056, float(rng.uniform(-20, 20)))
    for th, x, y, z in ((t["balls"][0], -1.08, .27, 0), (t["tops"][0], -.86, .26, 0), (t["balls"][1], -.74, .25, 0), (t["rings"][0], .16, .27, 0), (t["robots"][2], .32, .26, 0), (t["drums"][1], .48, .27, 0), (t["tops"][1], .64, .25, 0), (t["robots"][0], .80, .27, 0), (t["balls"][2], .99, .30, 0)):
        th.put(x, y, up, float(rng.uniform(-12, 12)) if th.root.name.startswith("robot") else float(rng.uniform(0, 60)))


def toys_tall(S):
    S.floor()
    rng, W = S.rng, S.wide
    t = _things(rng)
    step = paint("step red", (.24, .030, .030), .5, coat=.2)
    for z, y in ((.34, .20), (.66, .42)):
        block("board", (W, .26, .022), step, .002, (0, y, z - .011))
        block("face", (W, .01, z), step, 0, (0, y + .12, z / 2 - .01))
    B, D = t["bears"], t["dolls"]
    for x, th, turn in ((-1.05, B[1], 8), (-.80, D[0], -6), (-.55, t["drums"][0], 0), (-.33, B[3], -10), (-.12, t["robots"][1], 6), (.10, D[1], 4), (.36, t["xylo"][0], 0), (.62, B[2], 8), (.86, D[2], -8), (1.07, t["rings"][1], 0)):
        th.put(x, .20 if th not in B + D else .24, .34, turn)
    dolls_house(0).put(-.86, .42, .66, 4)
    B[0].put(-.47, .46, .66, 6, 1.35)
    horse(0).put(.02, .42, .66, -8)
    t["boats"][0].put(.42, .42, .66, 6, 1.25)
    B[4].put(.70, .46, .66, -9, 1.3)
    t["boats"][1].put(1.00, .42, .66, -5, 1.25)


def toys_wall(S):
    rng, W = S.rng, S.wide
    boards = [.14, .56, .94, 1.30, 1.64, 1.96]
    shelving(S, boards, .38, (.68, .66, .60), (.40, .50, .54))
    t, boxes = _things(rng), _boxes(rng, 14)
    B, D = t["bears"], t["dolls"]
    house, nags = [dolls_house(0), dolls_house(1)], [horse(0, .34), horse(1, .34)]
    stock(S, .14, .39, house + boxes[:5] + nags, stack=.5, most=1, untidy=2)
    stock(S, .56, .35, B, stack=0, most=3, back=.05, gap=.006, untidy=9)
    stock(S, .94, .33, boxes, stack=.8, most=3)
    stock(S, 1.30, .31, t["robots"] + t["cars"] + t["drums"] + t["rings"] + t["balls"] + t["tops"] + boxes[:3], stack=0, most=3, gap=.014, untidy=8)
    stock(S, 1.64, .29, D + B[1:2] + B[3:] + t["boats"][1:], stack=0, most=2, back=.05, gap=.008, untidy=8, depth=.2)
    stock(S, 1.96, .28, boxes[5:] + t["balls"], stack=.4, most=2)


def toys_low2(S):
    """Cars nose to tail, robots marching, boats."""
    S.floor()
    rng, W = S.rng, S.wide
    t = _things(rng)
    road = paint("road", (.10, .10, .11), .9)
    block("road", (W, .13, .006), road, 0, (0, .070, .003))
    for x in np.arange(-W / 2 + .05, W / 2, .12):
        block("dash", (.05, .006, .001), paint("line", (.70, .68, .60), .8), 0, (float(x), .070, .0066))
    for k in range(12):
        t["cars"][(k * 5) % 6].put(-W / 2 + (k + .5) * W / 12 + rng.normal(0, .008), .075, .007, float(rng.normal(0, 3)))
    block("step", (W, .22, .07), paint("step blue", (.035, .10, .17), .5, coat=.2), .003, (0, .285, .035))
    x = -W / 2 + .03
    for k, name in enumerate(("robots", "boats", "tops", "robots", "drums", "balls", "boats", "rings", "robots", "balls", "tops", "robots", "rings")):
        th = t[name][k % len(t[name])]
        if x + th.w > W / 2 - .01:
            break
        th.put(x + th.w / 2, .275, .07, float(rng.normal(0, 6)))
        x += th.w + .035


def toys_tall2(S):
    """Bears of all sizes in a heap on a great box, a rocking horse, kites over them."""
    S.floor()
    rng, W = S.rng, S.wide
    t, boxes = _things(rng), _boxes(rng, 6)
    crate = planks("box", (.42, .29, .16))
    for x, w, z in ((-.72, .84, .40), (.86, .56, .46)):
        block("chest", (w, .36, z), crate, .004, (x, .32, z / 2))
        for q in (-1, 1):
            block("band", (.03, .368, z + .004), paint("steel", (.55, .55, .56), .3, metal=1), .001, (x + q * (w / 2 - .06), .32, z / 2))
    B = t["bears"]
    for x, y, z, k, s, turn in ((-1.00, .32, .40, 0, 1.3, 10), (-.66, .34, .40, 2, 1.45, -6), (-.42, .28, .40, 1, 1.0, -14), (-.84, .22, .40, 3, 1.0, 4), (-.52, .20, .40, 3, .85, -8), (-1.06, .18, .40, 4, .8, 14)):
        B[k].put(x, y, z, turn, s)
    horse(1, .72).put(.16, .34, 0, -6)
    dolls_house(1).put(.80, .34, .46, -5, .95)
    t["dolls"][1].put(1.08, .28, .46, -12, .9)
    for i in range(3):
        boxes[i].put(.44 + .10 * (i % 2), .20, 0 + (boxes[0].h if i == 1 else 0), float(rng.normal(0, 5))) if i < 2 else None
    for x, z, k in ((-.20, 1.00, 0), (.44, 1.02, 1), (-1.12, 1.03, 2)):  # kites on their strings
        a, b = .15, .11
        o = mesh("kite", [(0, 0, a), (b, 0, .03), (0, 0, -a), (-b, 0, .03), (0, -.012, .03)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], None, False)
        for m in (wood(k), wood(k + 2)):
            o.data.materials.append(m)
        for i, p in enumerate(o.data.polygons):
            p.material_index = i % 2
        o.location, o.rotation_euler = (x, .50, z), (0, math.radians(20 * (-1) ** k), 0)
        cord([(x + (-1) ** k * -.05, .50, z - .14), (x + .03, .50, z - .22), (x - .03, .50, z - .30), (x + .02, .50, z - .38)], .0020, paint("string", (.62, .55, .42), .9))
