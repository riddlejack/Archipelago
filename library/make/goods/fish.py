"""A fishmonger's: whole fish in rows on crushed ice, fillets, prawns, crabs, oysters; smoked fish on a rail."""

from __future__ import annotations

import math

import bpy
import numpy as np

import kit
from figures import cord
from garden import Petals, green, one
from kit import ball, block, lathe, mesh, stuff
from meat import _hook, _noise, _rail, _slope, _srgb, parsley
from stage import Thing, everything, haven, paint, printed
from things import bottle, card, jar, planks, stock, tin, tray

PI = math.pi
WHITE, DARK = np.array([.72, .70, .66]), np.array([.012, .014, .016])


def _step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ whole fish

# length, height and thickness as shares of it, where it is highest, fork of the tail; colours of back, side and belly, of the fins;
# how large its scales are and how plain; its pattern
KINDS = {
    "bass": dict(L=.42, H=.235, T=.13, top=.36, fork=.30, back=(.040, .046, .044), side=(.27, .29, .29), belly=(.62, .60, .56), fin=(.10, .10, .09), shine=.10, scale=62, plain=.35, bars="line"),
    "snapper": dict(L=.38, H=.345, T=.14, top=.32, fork=.34, back=(.36, .028, .016), side=(.56, .125, .075), belly=(.72, .42, .34), fin=(.52, .055, .028), shine=.08, scale=40, plain=.45, bars="", eye=(.60, .10, .03)),
    "mackerel": dict(L=.33, H=.185, T=.13, top=.38, fork=.62, back=(.020, .115, .125), side=(.42, .50, .53), belly=(.76, .74, .71), fin=(.07, .08, .08), scale=0, plain=0, bars="mackerel"),
    "bream": dict(L=.29, H=.40, T=.14, top=.34, fork=.45, back=(.12, .13, .14), side=(.44, .46, .47), belly=(.70, .69, .67), fin=(.20, .19, .18), scale=48, plain=.32, bars="bream"),
    "salmon": dict(L=.72, H=.215, T=.12, top=.40, fork=.22, back=(.045, .065, .075), side=(.38, .42, .44), belly=(.74, .73, .71), fin=(.10, .11, .11), scale=95, plain=.22, bars="spots"),
    "cod": dict(L=.60, H=.21, T=.14, top=.30, fork=.06, back=(.115, .095, .045), side=(.27, .24, .14), belly=(.70, .67, .60), fin=(.13, .11, .06), shine=.02, scale=0, plain=0, bars="mottle"),
    "bonito": dict(L=.62, H=.25, T=.19, top=.38, fork=.75, back=(.012, .026, .060), side=(.30, .35, .40), belly=(.66, .67, .67), fin=(.03, .035, .05), scale=0, plain=0, bars="bonito"),
    "sardine": dict(L=.19, H=.20, T=.12, top=.42, fork=.55, back=(.020, .055, .085), side=(.50, .54, .56), belly=(.76, .75, .73), fin=(.18, .18, .16), scale=36, plain=.30, bars=""),
    "smoked": dict(L=.33, H=.19, T=.11, top=.38, fork=.55, back=(.080, .034, .008), side=(.40, .20, .045), belly=(.58, .36, .10), fin=(.14, .07, .02), scale=0, plain=0, bars="mackerel", dry=True),
}


def _outline(k):
    """Its back and its belly over its length, 0 at the snout and 1 where the tail fin begins."""
    s = np.linspace(0, 1, 90)
    t = k["top"]
    up = np.interp(s, [0, .04, .13, t, .62, .84, .95, 1], [.03, .16, .33, .52, .43, .20, .125, .14])
    down = np.interp(s, [0, .04, .13, t + .06, .66, .84, .95, 1], [.03, .13, .29, .48, .36, .155, .115, .13])
    w = np.ones(9) / 9
    up, down = (np.convolve(np.pad(q, 4, "edge"), w, "valid") for q in (up, down))
    up[0] = down[0] = .012
    return s, up * k["H"] * k["L"], -down * k["H"] * k["L"]


def _hide(rng, k, s, up, down, w: int = 1000, h: int = 330) -> np.ndarray:
    """The side of the fish, snout on the left."""
    y, x = np.mgrid[0:h, 0:w]
    x, y = x / w, up.max() - y / h * (up.max() - down.min())
    q = np.clip((y - np.interp(x, s, down)) / (np.interp(x, s, up) - np.interp(x, s, down)), 0, 1)
    n, f = _noise(rng, 2, 9), _noise(rng, 14, 60)
    u, v = x * 3, q * .8  # (about square)
    e = q + .035 * n(u, v)
    back, side, belly = (np.array(k[c]) for c in ("back", "side", "belly"))
    im = belly + (side - belly) * _step(.10, .46, e)[..., None]
    im = im + (back - im) * _step(.50, .84, e)[..., None]
    gill = .185 + .100 * np.sqrt(np.clip(1 - ((q - .40) / .56) ** 2, 0, 1))
    body = _step(0, .012, x - gill)
    if k["scale"]:  # rows of scales, each with a bright middle and a dark rim, fading toward head and tail
        N = k["scale"]
        a, b = x * N, (y / k["L"]) * N * 1.55
        r1 = np.hypot(((a + .5 * (np.floor(b) % 2)) % 1) - .30, (b % 1) - .5)
        g = _step(.62, .28, r1) - .55
        im *= (1 + k["plain"] * 1.5 * g * body * (1 - .5 * _step(.85, 1, x)) * (.55 + .45 * _step(.1, .4, q)))[..., None]
    p = k["bars"]
    if p == "mackerel":
        wave = np.sin(x * 105 + 2.6 * np.sin(q * 15) + 1.5 * n(u, v * 2))
        bar = _step(.05, .5, wave) * _step(.545, .62, q + .03 * np.sin(x * 60)) * _step(.13, .17, x)
        im = im * (1 - bar[..., None] * .92) + DARK * bar[..., None] * .92
        im = im * (1 - (_step(.86, .97, q) * .7)[..., None])
    elif p == "bonito":
        bar = _step(.35, .8, np.sin((q - x * .35) * 46)) * _step(.56, .66, q) * _step(.32, .40, x) * .8
        im = im * (1 - bar[..., None]) + DARK * bar[..., None]
    elif p == "spots":
        for _ in range(70):
            sx, sq, r = rng.uniform(.10, .92), rng.uniform(.58, .97), rng.uniform(.0025, .0055)
            d = np.hypot(x - sx, (q - sq) * .20) / r
            im *= (1 - .85 * _step(1.3, .7, d))[..., None]
    elif p == "mottle":
        m = _step(-.2, 1.0, _noise(rng, 5, 16)(u, v)) * _step(.38, .60, q)
        im = im * (1 - .55 * m[..., None])
    elif p == "bream":
        im = im * (1 - .8 * (_step(.055, .02, np.hypot(x - .30, (q - .72) * .4)))[..., None])
        im = im + (np.array([.60, .42, .06]) - im) * (_step(.03, .012, np.abs(x - .115 - .03 * (1 - q))) * _step(.62, .75, q) * .75)[..., None]
    if p in ("line", "mottle", "spots", "bream"):  # the line along its side
        at = .60 + .10 * _step(.55, .2, x)
        c = (_step(.012, .004, np.abs(q - at)) * body * .45)[..., None]
        im = im * (1 - c) + (WHITE if p == "mottle" else DARK * 4) * c
    # the head: smooth, a plate with a dark edge that lifts, the mouth; a little blood under the gill
    im *= (1 - .60 * _step(.008, .001, np.abs(x - gill)) * _step(.02, .10, q) * _step(.97, .85, q))[..., None]
    im *= (1 - .30 * _step(.030, .0, x - gill) * (x > gill))[..., None]
    pre = .140 + .060 * np.sqrt(np.clip(1 - ((q - .36) / .40) ** 2, 0, 1))
    im *= (1 - .16 * _step(.012, .001, np.abs(x - pre)) * _step(.75, .5, q))[..., None]
    cheek = _noise(rng, 9, 40)(u, v) * (1 - body)
    im = im * (1 + .13 * cheek + .10 * _noise(rng, 3, 8)(u, v) * (1 - body))[..., None]
    im = im + (back - im) * ((1 - body) * _step(.45, .75, q) * .55)[..., None]
    red = (_step(.035, .0, np.abs(x - gill - .004)) * _step(.35, .10, q))[..., None] * (0 if k.get("dry") else .5)
    im = im * (1 - red) + np.array([.30, .035, .025]) * red
    im *= (1 - .85 * _step(.022, .006, np.abs(q - .36 + x * .8)) * (x < .085))[..., None]
    im *= (1 + .10 * n(u * 2, v * 2) + .05 * f(u, v))[..., None]
    return np.clip(im, 0, 1)


def _rays(rng, colour, n: int = 22) -> np.ndarray:
    v, u = np.mgrid[0:160, 0:200]
    u, v = u / 200, 1 - v / 160
    line = .5 + .5 * np.cos(u * n * 2 * PI)
    im = np.array(colour) * (.55 + .75 * line ** 2)[..., None] * (1 + .5 * v)[..., None]
    return np.clip(im * (1 + .15 * _noise(rng, 1, 6)(u, v))[..., None], 0, 1)


def fish(rng, kind: str, bend: float = 0) -> Thing:
    """One lying on its side, snout to the left, back away from the street. `bend`: how far its tail swings, in lengths."""
    k = KINDS[kind]
    s, up, down = _outline(k)
    L, na = k["L"] * .86, 40
    dry = k.get("dry", False)
    thick = np.sqrt(np.clip((up - down) / (up - down).max(), 0, 1)) ** 1.35 * k["T"] * k["L"]
    a = np.linspace(0, 2 * PI, na, endpoint=False)
    X = lambda q: (q - .5) * k["L"] - (k["L"] - L) / 2 * 0 - .07 * k["L"] * (2 * q - 1)
    sway = lambda q: bend * k["L"] * np.clip(q - .30, 0, 1) ** 2 * 2
    v, uv = [], []
    lo, hi = down.min(), up.max()
    for S, U, D, T in zip(s, up, down, thick):
        mid, half = (U + D) / 2, (U - D) / 2
        for A in a:
            c, z = math.cos(A), math.sin(A)
            y = mid + half * math.copysign(abs(c) ** .92, c)
            v.append((X(S), y + sway(S), T / 2 * (1 + (abs(z) ** .85 * math.copysign(1, z)) * (1 if z > 0 else .8))))
            uv.append((S, (y - lo) / (hi - lo)))
    m = len(s)
    f = [(j * na + i, j * na + (i + 1) % na, (j + 1) * na + (i + 1) % na, (j + 1) * na + i) for j in range(m - 1) for i in range(na)] + [tuple(range(na))[::-1], tuple(range((m - 1) * na, m * na))]
    hide = printed(_srgb(_hide(rng, k, s, up, down)).astype(np.float32), .42 if dry else .32, coat=.25 if dry else .7, metal=.1 if dry else k.get("shine", .20))
    parts = [mesh("fish", v, f, hide, True, uv)]
    fin = printed(_srgb(_rays(rng, k["fin"])).astype(np.float32), .4, coat=.4)
    U, D, T = (lambda q, r=r: np.interp(q, s, r) for r in (up, down, thick))
    H = k["H"] * k["L"]
    Z = lambda q: T(q) / 2

    def along(q0, q1, high, side, lean=.7, dip=0.):
        """A fin that stands on its back or under its belly."""
        def at(u, w):
            q = q0 + (q1 - q0) * u
            tall = high * H * np.sin(np.clip(u * 1.08 + .10, 0, 1) * PI) ** .55 * (1 - dip * np.exp(-((u - .55) / .08) ** 2)) * (1 - .35 * u)
            edge = U(q) if side > 0 else D(q)
            return X(q) + w * tall * lean, edge * .97 + side * w * tall + sway(q), Z(q) + .0015 * np.sin(u * 40) * w
        parts.append(kit.sheet("fin", at, 30, 6, fin))
    if kind in ("mackerel", "bonito", "smoked"):
        along(.36, .50, .22, 1), along(.62, .70, .16, 1), along(.63, .71, .16, -1)
        for q in np.linspace(.74, .94, 6):
            along(q, q + .022, .07, 1), along(q, q + .022, .07, -1)
    elif kind == "salmon":
        along(.43, .56, .34, 1), along(.80, .835, .16, 1), along(.70, .79, .26, -1)
    elif kind == "sardine":
        along(.42, .56, .30, 1), along(.72, .82, .10, -1)
    else:
        along(.32, .84, .23, 1, dip=.65 if kind in ("bass", "cod") else .15), along(.66, .82, .22, -1)
    along(.34, .39, .30, -1, 1.6)
    ped, long_ = float(U(1.) - D(1.)), k["L"] * .155
    wide, c1 = H * (.36 if k["fork"] < .4 else .46), float(U(1.) + D(1.)) / 2 + float(sway(1.))

    def tail(u, w):
        t = 2 * u - 1
        far = long_ * (1 - k["fork"] * (1 - np.abs(t) ** 1.3)) * (1 if k["fork"] > .1 else 1 - .12 * t * t)
        return X(1.) - .004 + w * far, c1 + t * (ped / 2 + w ** .8 * wide) + bend * k["L"] * w * .25, Z(1.) + .003 * np.sin(t * 5) * w
    parts.append(kit.sheet("tail", tail, 34, 10, fin))
    qz = lambda q: Z(q) * 1.93

    def breast(u, w):  # laid back along its side
        far = H * .50 * np.sin(np.clip(.18 + u * .80, 0, 1) * PI) ** .6
        a_ = -.42 + .75 * u
        return X(.285) + w * far * np.cos(a_), D(.33) * .05 - .06 * H + (u - .5) * .12 * H + w * far * np.sin(a_) - .10 * H, qz(.33) + .004 + .006 * w - .004 * u
    parts.append(kit.sheet("fin", breast, 16, 8, fin))
    er, ex = H * (.105 if kind not in ("bream", "snapper") else .088), .108
    ey, ez = U(ex) * .36, qz(ex) * .985
    ring = paint(f"iris {kind}", k.get("eye", (.50, .44, .28)), .25, coat=1, metal=.3)
    parts += [ball("iris", er, ring, (X(ex), ey, ez), (1, 1, .50), 24), ball("pupil", er * .66, paint("pupil", (.006, .007, .010), .08, coat=1), (X(ex), ey, ez + er * .24), (1, 1, .50), 20)]
    return one(*parts, name=kind)


def flat(rng, L: float = .34, pale: bool = False) -> Thing:
    """A sole or a turbot, brown side up, a fringe of fin all round it."""
    n = 260
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r = np.hypot(x, y)
    f, g = _noise(rng, 1.5, 6), _noise(rng, 8, 30)
    c = np.array([.17, .115, .055]) * (1 + .35 * f(x, y) + .14 * g(x, y))[..., None]
    for _ in range(26):
        sx, sy, q = rng.uniform(-.75, .75), rng.uniform(-.75, .75), rng.uniform(.015, .04)
        c = c + (np.array([.42, .15, .035]) - c) * (_step(1.2, .7, np.hypot(x - sx, y - sy) / q) * .8)[..., None]
    c *= (1 - .55 * _step(.022, .006, np.abs(y + .05 * np.sin(x * 3))) * (x > -.55))[..., None]
    a = np.arctan2(y, x)
    k = _step(.80, .86, r)[..., None]
    c = c * (1 - k) + np.array([.13, .085, .04]) * (.6 + .6 * (.5 + .5 * np.cos(a * 150)))[..., None] * k
    m = printed(_srgb(np.clip(c, 0, 1)).astype(np.float32), .3, coat=.7)
    A = np.linspace(0, 2 * PI, 91)
    v, uv = [], []
    for R, z in ((.0, .026), (.35, .024), (.62, .017), (.82, .006), (.90, .0035), (1.0, .003)):
        for q in A:
            wide = .27 * (1 - .25 * math.cos(q)) * (1 + (.03 * math.sin(q * 40) if R == 1 else 0))
            v.append((math.cos(q) * R * L * .44, math.sin(q) * R * L * wide, z * L / .34 + .001))
            uv.append((.5 + math.cos(q) * R * .49, .5 + math.sin(q) * R * .49))
    body = mesh("sole", v, [(j * 91 + i, (j + 1) * 91 + i, (j + 1) * 91 + i + 1, j * 91 + i + 1) for j in range(5) for i in range(90)], m, True, uv)
    fin = printed(_srgb(_rays(rng, (.14, .09, .045), 14)).astype(np.float32), .4, coat=.4)
    end = kit.sheet("tail", lambda u, w: (L * .41 + w * L * .15, (2 * u - 1) * L * (.045 + .075 * w), .004 + 0 * u), 14, 6, fin)
    parts = [body, end]
    for dy in (-.035, .045):
        parts += [ball("eye", .0075, paint("iris sole", (.38, .30, .12), .25, coat=1), (-L * .33, dy * L, .015 * L / .34), (1, 1, .8), 16), ball("pupil", .0040, paint("pupil", (.006, .007, .010), .08, coat=1), (-L * .33, dy * L, .020 * L / .34), (1, 1, .7), 14)]
    return one(*parts, name="flat")


# ------------------------------------------------------------------------------------------------ cut fish

def fillet(rng, kind: str = "salmon", L: float = .30, w: float = .115) -> Thing:
    """A side with its flakes showing."""
    n = 300
    y, x = np.mgrid[0:n // 2, 0:n] / n
    y = y * 2 - .5
    f = _noise(rng, 2, 8)
    flesh, fat = {"salmon": ((.80, .20, .060), (.86, .50, .30)), "white": ((.72, .66, .58), (.80, .77, .72)), "smoked": ((.66, .33, .045), (.74, .46, .12))}[kind]
    chev = np.sin((x * 15 - np.abs(y) * 7.5 + .16 * f(x, y)) * 2 * PI)
    k = np.clip(_step(.72, .98, chev) * (.45 + .6 * np.abs(y)) + _step(.035, .008, np.abs(y + .02 * f(x * 2, 0))) * .7, 0, 1)[..., None] * (.85 if kind == "salmon" else .6)
    c = np.array(flesh) * (1 + .07 * f(x * 2, y * 2))[..., None]
    c = c * (1 - k) + np.array(fat) * k
    m = printed(_srgb(np.clip(c, 0, 1)).astype(np.float32), .26, coat=.6)

    def at(u, v):
        q = 2 * v - 1
        wide = w / 2 * (1 - .55 * u ** 3) * np.clip(np.minimum(u * 14 + .25, (1 - u) * 14 + .3), 0, 1) ** .5
        edge = np.clip(1 - np.abs(q) ** 5, 0, 1) ** .5 * np.clip(np.minimum(u, 1 - u) * 22, 0, 1) ** .5
        return (u - .5) * L, q * wide, .001 + (.021 * (1 - .4 * u) * (1 - .15 * np.cos(q * 5))) * edge
    return one(kit.sheet("fillet", at, 60, 30, m), name="fillet")


def steak(rng, kind: str = "tuna", size: float = .13, thick: float = .026) -> Thing:
    """Cut across the fish: rings of muscle round the bone."""
    n = 240
    y, x = np.mgrid[0:n, 0:n] / n * 2 - 1
    r, a = np.hypot(x, y * 1.12), np.arctan2(y, x)
    f = _noise(rng, 1, 5)
    flesh, line = {"tuna": ((.28, .018, .022), (.46, .10, .08)), "salmon": ((.80, .21, .065), (.88, .54, .34))}[kind]
    ring = np.sin((r * 6.5 + .8 * np.abs(np.cos(a)) + .30 * f(x, y)) * 2 * PI)
    k = _step(.80, .99, ring)[..., None] * (.35 + .4 * _step(-.4, .8, f(y * 2, x * 2)))[..., None]
    c = np.array(flesh) * (1 + .10 * f(x * 2, y * 2))[..., None]
    c = c * (1 - k) + np.array(line) * k
    cross = np.maximum(_step(.022, .006, np.abs(x)), _step(.018, .005, np.abs(y - .05)))[..., None] * .55
    c = c * (1 - cross) + np.array(line) * cross
    bone = _step(.075, .055, np.hypot(x, y - .05))[..., None]
    c = c * (1 - bone) + np.array([.66, .56, .46]) * bone
    rim = _step(.955, .985, r)[..., None]
    c = c * (1 - rim) + np.array([.12, .13, .14]) * rim
    m = printed(_srgb(np.clip(c, 0, 1)).astype(np.float32), .24, coat=.6)
    A = np.linspace(0, 2 * PI, 73)
    R = size / 2 * (1 + .10 * np.cos(2 * A) - .05 * np.sin(A))
    v, uv = [], []
    for s, z in ((0, 1), (.6, 1), (.95, 1), (1, .85), (1.01, .4), (.97, 0)):
        for q, t in zip(A, R):
            v.append((math.cos(q) * t * s, math.sin(q) * t * s, thick * z))
            uv.append((.5 + math.cos(q) * min(s, .985) * .49, .5 + math.sin(q) * min(s, .985) * .49))
    return one(mesh("steak", v, [(j * 73 + i, (j + 1) * 73 + i, (j + 1) * 73 + i + 1, j * 73 + i + 1) for j in range(5) for i in range(72)], m, True, uv), name="steak")


# ------------------------------------------------------------------------------------------------ shellfish

def _shell(name, colour, other, scale=30, rough=.32, coat=.5, bump=.4, fine=120):
    from things import skin
    return skin(name, colour, other, scale, rough, coat, bump, fine)


def prawn(rng, size: float = .085) -> Thing:
    """Boiled: curled up, its feelers trailing."""
    m = _shell("prawn", (.76, .20, .085), (.84, .42, .26), 26, .28, .6)
    t = np.linspace(0, 1, 46)
    ang = -.25 + t * 3.5
    r0 = size * .36 * (1 - .22 * t)
    cx, cz = np.cos(ang) * r0, np.sin(ang) * r0
    seg = 1 + .07 * np.abs(np.sin(t * 7 * PI)) * (t > .28)
    thick = size * np.interp(t, [0, .06, .22, .45, .8, .95, 1], [.02, .09, .135, .125, .075, .045, .02]) * seg
    v = []
    for x, z, q, A in zip(cx, cz, thick, ang):
        for b in np.linspace(0, 2 * PI, 17):
            o = math.cos(b) * q
            v.append((x + math.cos(A) * o, z + math.sin(A) * o, size * .13 + math.sin(b) * q * .85))
    parts = [mesh("prawn", v, [(j * 17 + i, (j + 1) * 17 + i, (j + 1) * 17 + i + 1, j * 17 + i + 1) for j in range(45) for i in range(16)], m)]
    ex, ey, A = cx[-1], cz[-1], ang[-1] + PI / 2
    for d in (-.45, 0, .45):  # the fan of its tail
        parts.append(ball("fan", size * .10, m, (ex + math.cos(A + d) * size * .09, ey + math.sin(A + d) * size * .09, size * .12), (1, .42, .18), 12))
        parts[-1].rotation_euler = (0, 0, A + d)
    for i in range(7):
        q = .22 + i * .08
        j = int(q * 45)
        w = ang[j]
        parts.append(cord([(cx[j] - math.cos(w) * thick[j] * .8, cz[j] - math.sin(w) * thick[j] * .8, size * .12), (cx[j] - math.cos(w + .4) * size * .26, cz[j] - math.sin(w + .4) * size * .26, size * .07)], size * .009, m, res=2))
    A0 = ang[0] - PI / 2
    for d in (-.25, .1):
        parts.append(cord([(cx[1], cz[1], size * .15), (cx[1] + math.cos(A0 + d) * size * .4, cz[1] + math.sin(A0 + d) * size * .4, size * .24), (cx[1] + math.cos(A0 + d * 3) * size * .9, cz[1] + math.sin(A0 + d * 3) * size * .9, size * .05)], size * .006, m, res=4))
    parts.append(ball("eye", size * .024, paint("pupil", (.006, .007, .010), .08, coat=1), (cx[4], cz[4], size * .13 + thick[4]), n=10))
    return one(*parts, name="prawn")


def crab(rng, w: float = .17) -> Thing:
    """Boiled, facing the street."""
    m, pale = _shell("crab", (.58, .115, .030), (.72, .26, .085), 24, .34, .45, .7, 70), _shell("crab under", (.76, .42, .18), (.80, .58, .36), 20, .4, .3)
    A = np.linspace(0, 2 * PI, 97)
    v = []
    for s, z in ((0, 1.0), (.3, .97), (.6, .80), (.85, .48), (1.0, .10), (.96, -.05), (.7, -.35), (0, -.42)):
        for q in A:
            front = max(0., -math.sin(q))
            teeth = 1 + (.035 * abs(math.sin(q * 11)) if s > .8 and math.sin(q) < .25 else 0)
            v.append((math.cos(q) * w / 2 * s * teeth, math.sin(q) * w * .33 * s * teeth * (1 - .12 * front), .034 + z * w * .15 * (1 + .1 * math.cos(q * 3) * s)))
    parts = [mesh("shell", v, [(j * 97 + i, (j + 1) * 97 + i, (j + 1) * 97 + i + 1, j * 97 + i + 1) for j in range(7) for i in range(96)], m)]
    for e in (-1, 1):
        for i in range(4):  # legs folded beside it
            a0 = (-.15 + i * .30)
            x0, y0 = e * w * .40 * math.cos(a0 * .6), w * .26 * math.sin(a0)
            kx, ky = x0 + e * w * (.36 - .03 * i), y0 + w * (.02 + .12 * i)
            parts += [cord([(x0, y0, .030), ((x0 + kx) / 2, (y0 + ky) / 2, .048), (kx, ky, .046)], w * .033, m, res=3), cord([(kx, ky, .046), (kx + e * w * .10, ky - w * .10, .030), (kx + e * w * .07, ky - w * .24, .010)], w * .020, m, res=3)]
        # the claw: arm, hand, and two fingers, dark at their tips
        parts += [cord([(e * w * .34, -w * .16, .032), (e * w * .56, -w * .22, .040), (e * w * .52, -w * .36, .036)], w * .050, m, res=3), ball("hand", w * .115, m, (e * w * .38, -w * .43, .034), (1.35, .78, .72), 24)]
        parts += [cord([(e * w * .28, -w * .46, .038), (e * w * .17, -w * .49, .040), (e * w * .10, -w * .45, .036)], w * .032, pale, res=3), cord([(e * w * .28, -w * .41, .030), (e * w * .18, -w * .41, .030), (e * w * .11, -w * .435, .032)], w * .026, pale, res=3)]
        parts.append(ball("eye", w * .017, paint("pupil", (.006, .007, .010), .08, coat=1), (e * w * .07, -w * .30, .044), n=10))
    return one(*parts, name="crab")


def lobster(rng, L: float = .30) -> Thing:
    """Boiled, its claws to the street."""
    m = _shell("lobster", (.52, .040, .014), (.66, .115, .035), 22, .26, .7, .5, 90)
    s = np.linspace(0, 1, 60)
    ring = 1 + .10 * np.abs(np.sin((s - .45) / .43 * 6 * PI)) * (s > .45) * (s < .88)
    R = L * np.interp(s, [0, .05, .2, .42, .46, .85, .9, 1], [.012, .045, .088, .092, .080, .058, .05, .02]) * ring
    v = [(math.cos(q) * r, -L * .28 + S * L * .80, .030 + math.sin(q) * r * .80) for S, r in zip(s, R) for q in np.linspace(0, 2 * PI, 25)]
    parts = [mesh("lobster", v, [(j * 25 + i, j * 25 + i + 1, (j + 1) * 25 + i + 1, (j + 1) * 25 + i) for j in range(59) for i in range(24)], m)]
    for d in (-.8, -.4, 0, .4, .8):
        o = ball("fan", L * .075, m, (math.sin(d) * L * .07, L * .50 + math.cos(d) * L * .07, .022), (.55, 1.1, .16), 16)
        o.rotation_euler = (0, 0, -d)
        parts.append(o)
    for e in (-1, 1):
        big = 1.12 if e > 0 else .95
        parts.append(cord([(e * L * .06, -L * .18, .030), (e * L * .17, -L * .27, .036), (e * L * .17, -L * .38, .034)], L * .026, m, res=3))
        o = ball("hand", L * .090 * big, m, (e * L * .175, -L * .50, .034), (.68, 1.45, .50), 28)
        o.rotation_euler = (0, 0, e * .12)
        parts += [o, cord([(e * L * .15, -L * .56, .036), (e * L * .125, -L * .66, .038), (e * L * .15, -L * .745, .034)], L * .024 * big, m, res=3), cord([(e * L * .21, -L * .56, .034), (e * L * .225, -L * .66, .036), (e * L * .175, -L * .755, .034)], L * .019 * big, m, res=3)]
        for i in range(4):
            y0 = -L * .10 + i * L * .055
            parts.append(cord([(e * L * .07, y0, .026), (e * L * .19, y0 + L * .01 * i, .042), (e * L * .25, y0 - L * .05 + L * .035 * i, .004)], L * .010, m, res=3))
        parts.append(cord([(e * L * .02, -L * .27, .040), (e * L * .06, -L * .50, .085), (e * L * .30, -L * .60, .060), (e * L * .46, -L * .35, .010)], L * .0055, m, res=6))
        parts.append(ball("eye", L * .012, paint("pupil", (.006, .007, .010), .08, coat=1), (e * L * .028, -L * .262, .046), n=10))
    return one(*parts, name="lobster")


def mussel(rng, size: float = .062) -> Thing:
    m = _shell("mussel", (.010, .012, .022), (.030, .035, .065), 40, .22, .8, .35, 160)
    t, a = np.linspace(0, 1, 22), np.linspace(0, 2 * PI, 25)
    w = np.sin(np.clip(t, 0, 1) ** .62 * PI) ** .62 * size * .235 + 1e-4
    v = [((S - .5) * size, math.cos(q) * R + size * .10 * math.sin(S * PI), size * .16 + math.sin(q) * R * .72 * (1 - .22 * (abs(math.sin(q)) < .15))) for S, R in zip(t, w) for q in a]
    return one(mesh("mussel", v, [(j * 25 + i, (j + 1) * 25 + i, (j + 1) * 25 + i + 1, j * 25 + i + 1) for j in range(21) for i in range(24)], m), name="mussel")


def oyster(rng, open_: bool = True, size: float = .095) -> Thing:
    """On the half shell, or shut."""
    rough = _shell("oyster", (.20, .18, .15), (.42, .39, .33), 34, .8, .1, 1, 60)
    n = _noise(rng, .4, 1.8, 14)
    a = np.linspace(0, 2 * PI, 73)
    rim = size / 2 * (1 + .10 * n(np.cos(a), np.sin(a)) + .035 * np.sin(a * 17)) * (1 - .24 * np.cos(a)) * .92
    rows = [(.0, 0), (.45, .003), (.80, .012), (1.0, .023)]
    v = [(math.cos(q) * r * s * 1.22, math.sin(q) * r * s, z + (.003 * math.sin(q * 9) * s)) for s, z in rows for q, r in zip(a, rim)]
    f = [(j * 73 + i, (j + 1) * 73 + i, (j + 1) * 73 + i + 1, j * 73 + i + 1) for j in range(3) for i in range(72)]
    parts = [mesh("under", v, f, rough)]
    if open_:
        pearl, flesh = stuff("pearl", (.60, .58, .54), .25, coat=.6, film=380), _shell("oyster meat", (.30, .25, .15), (.46, .41, .31), 30, .15, 1, .4, 60)
        v = [(math.cos(q) * r * s * 1.22, math.sin(q) * r * s, z + (.003 * math.sin(q * 9) * s)) for s, z in ((0, .008), (.5, .009), (.72, .014), (.86, .0195), (.88, .0170)) for q, r in zip(a, rim)]
        parts.append(mesh("pearl", v, [(j * 73 + i, (j + 1) * 73 + i, (j + 1) * 73 + i + 1, j * 73 + i + 1) for j in range(4) for i in range(72)], pearl))
        q = np.linspace(0, 2 * PI, 49)
        v = [(math.cos(w) * size * .40 * s * (1 + .08 * n(math.cos(w) * 2, math.sin(w) * 2)), math.sin(w) * size * .25 * s * (1 + .10 * n(math.sin(w) * 2, 3)), .009 + h + (.0016 * math.sin(w * 13) if s > .75 else 0)) for s, h in ((0, .0085), (.4, .0080), (.75, .0050), (1, .002)) for w in q]
        parts.append(mesh("meat", v, [(j * 49 + i, (j + 1) * 49 + i, (j + 1) * 49 + i + 1, j * 49 + i + 1) for j in range(3) for i in range(48)], flesh))
    else:
        v = [(math.cos(q) * r * s * 1.22, math.sin(q) * r * s, z + (.003 * math.sin(q * 9) * s) + .0025 * math.sin(s * 25)) for s, z in ((1.0, .023), (.85, .030), (.6, .036), (.3, .040), (0, .041)) for q, r in zip(a, rim)]
        parts.append(mesh("lid", v, [(j * 73 + i, (j + 1) * 73 + i, (j + 1) * 73 + i + 1, j * 73 + i + 1) for j in range(4) for i in range(72)], rough))
    return one(*parts, name="oyster")


def scallop(rng, size: float = .105) -> Thing:
    """Its shell, ribbed like a fan."""
    m = _shell("scallop", (.60, .30, .19), (.76, .60, .48), 16, .5, .2, .3, 80)

    def at(u, w):
        a = (u - .5) * 2.35
        rib = np.abs(np.sin(u * 15 * PI))
        r = size * .92 * w * (1 + .02 * rib)
        return np.sin(a) * r, -size * .42 + np.cos(a) * r, .002 + size * .24 * np.sin(np.clip(w * .92 + .08, 0, 1) * PI) ** .7 * np.cos(a * .62) + .0035 * rib * w
    ear = mesh("ear", [(-size * .27, -size * .44, .004), (size * .27, -size * .44, .004), (size * .22, -size * .28, .012), (-size * .22, -size * .28, .012)], [(0, 1, 2, 3)], m, False)
    return one(kit.sheet("fan", at, 121, 16, m), ear, name="scallop")


def squid(rng, L: float = .26) -> Thing:
    m = _shell("squid", (.70, .56, .52), (.52, .22, .20), 70, .2, .8, .1)
    s = np.linspace(0, 1, 40)
    R = L * np.interp(s, [0, .04, .3, .6, .64, .68, .75, .8], [.004, .02, .088, .098, .085, .060, .062, .03])
    parts = [mesh("squid", [(-L * .5 + S * L * .95, math.cos(q) * r, .001 + r * .62 * (1 + math.sin(q))) for S, r in zip(s, R) for q in np.linspace(0, 2 * PI, 25)], [(j * 25 + i, (j + 1) * 25 + i, (j + 1) * 25 + i + 1, j * 25 + i + 1) for j in range(39) for i in range(24)], m)]
    parts.append(kit.sheet("fins", lambda u, w: (-L * .49 + u * L * .34, (2 * w - 1) * L * .20 * np.sin(np.clip(u, .02, .98) * PI) ** .7, .016 + .003 * np.sin(u * 9 + w * 7)), 26, 20, m))
    for i in range(9):
        y, e = (i - 4) * L * .013, float(rng.uniform(-1, 1))
        far = L * (.30 if i not in (2, 6) else .46)
        parts.append(cord([(L * .26, y, .016), (L * .26 + far * .4, y * 2 + e * .008, .012), (L * .26 + far * .8, y * 3 - e * .012, .006), (L * .26 + far, y * 3 + e * .014, .005)], L * .013 * (1 if far < L * .4 else .6), m, res=4))
    e = ball("eye", L * .025, paint("pupil", (.006, .007, .010), .08, coat=1), (L * .20, -L * .045, L * .055), n=12)
    return one(*parts, e, name="squid")


# ------------------------------------------------------------------------------------------------ what it lies on

def _chips(rng) -> list:
    m = paint("chip", (.86, .91, .94), .10, glass=.55, ior=1.31, coat=.5)
    out = []
    for k in range(6):
        v = rng.normal(0, 1, (9, 3))
        v = v / np.linalg.norm(v, axis=1)[:, None] * rng.uniform(.6, 1.1, (9, 1)) * .011
        bpy.ops.object.select_all(action="DESELECT")
        o = mesh("chip", v, [], m, False)
        import bmesh
        b = bmesh.new()
        b.from_mesh(o.data)
        bmesh.ops.convex_hull(b, input=b.verts)
        b.to_mesh(o.data)
        b.free()
        out.append(Thing(o, name="chip"))
    return out


def ice(S, x: float, w: float, d: float, z: float = 0, y: float = 0, chips: int = 260, rough: float = .012):
    """A bed of crushed ice, w wide from y = 0 back to d."""
    rng = S.rng
    n = _noise(rng, 4, 22, 40)
    m = paint("ice", (.76, .82, .85), .30, coat=.6, sub=.35, sub_r=(.6, .9, 1), sub_scale=.02)
    if "ice bump" not in m:
        m["ice bump"] = 1
        kit.grain(m, 95, 1, .006, 2, kind="voronoi")
    hump = lambda u, v: z + rough * .8 * n(u * w * 1.7 + x, v * d * 1.7)
    kit.sheet("ice", lambda u, v: (x + (u - .5) * w, y + v * d, np.where((v < .015) | (v > .985), z - .03, hump(u, v))), int(w * 130), int(d * 130), m)
    if "chips" not in S.__dict__:
        S.chips = _chips(rng)
    for _ in range(chips):
        u, v = rng.uniform(0, 1), rng.uniform(.02, .98)
        S.chips[int(rng.integers(6))].put(x + (u - .5) * w, y + v * d, float(hump(np.float64(u), np.float64(v))) + .003, tuple(rng.uniform(0, 360, 3)), float(rng.uniform(.5, 1.25)))


def _lay(S, some: list, x: float, w: float, d: float, step: float, turn: float, z: float = .010, y0: float = .02, rise: float = .010, rows: int = 1, lean: float = 0):
    """Fish side by side, each on the edge of the one before."""
    rng = S.rng
    across = abs(math.cos(math.radians(turn))) < .7  # they point to the street, and the row runs along it
    for r in range(rows):
        n = max(1, int((w if across else d) / step))
        for i in range(n):
            q = (i + .5) * step - n * step / 2
            t = some[int(rng.integers(len(some)))]
            at = (x + q, y0 + (r + .5) * d / rows) if across else (x + rng.normal(0, .012), y0 + d / 2 - q)
            t.put(at[0] + rng.normal(0, .003), at[1] + rng.normal(0, .004) * across, z + rise * (r * 0 + (i % 2) * .6), (0, lean, turn + float(rng.normal(0, 3))), float(rng.uniform(.95, 1.05)))


def _heap(S, some: list, x: float, y: float, w: float, d: float, z: float, n: int, high: float, flat_: float = 40):
    rng = S.rng
    for i in range(n):
        a, q = i * 2.39996, math.sqrt((i + .5) / n)
        h = z + high * math.sqrt(max(0, 1 - q * q))
        some[int(rng.integers(len(some)))].put(x + math.cos(a) * q * w / 2, y + math.sin(a) * q * d / 2, h, (float(rng.uniform(-flat_, flat_)), float(rng.uniform(-flat_, flat_)), float(rng.uniform(0, 360))), float(rng.uniform(.88, 1.08)))


def _front(S, z: float, y: float = 0, tiles: bool = True):
    """The foot of the counter: white tiles, one row of blue."""
    rng, W = S.rng, S.wide
    white, blue = paint("tile", (.70, .72, .71), .12, coat=.7), paint("blue tile", (.018, .085, .20), .12, coat=.7)
    block("grout", (W, .01, z), paint("grout", (.40, .41, .40), .9), 0, (0, y + .009, z / 2))
    n, h = 24, .1
    for j in range(int(z / h + .3)):
        for i in range(n):
            block("tile", (W / n - .004, .008, h - .004), blue if j == int(z / h + .3) - 1 else white, .002, (-W / 2 + (i + .5) * W / n, y, (j + .5) * h), 1).rotation_euler = (float(rng.normal(0, .004)), 0, float(rng.normal(0, .004)))


def fish_low(S):
    """Six heaps on one sloping bed of ice."""
    S.floor()
    rng, W, n = S.rng, S.wide, 6
    ice(S, 0, W, .50, .015, 0, 1500)
    block("lip", (W, .012, .055), paint("steel", (.55, .55, .56), .3, metal=1), .002, (0, -.008, .010))
    w = W / n
    at = [-W / 2 + (k + .5) * w for k in range(n)]
    _lay(S, [fish(rng, "mackerel", b) for b in (-.05, .04, .08)], at[0], w - .05, .42, .066, 82, rows=2, z=.022)
    _lay(S, [fish(rng, "snapper", b) for b in (0, .05)], at[1], w, .40, .092, 12, z=.030, lean=-4)
    f = [fillet(rng, "salmon") for _ in range(3)]
    for i in range(5):
        f[i % 3].put(at[2] - .135 + i * .068, .22, .026 + .004 * (i % 2), (0, -14, 90 + float(rng.normal(0, 2))), 1.15)
    _heap(S, [prawn(rng, s) for s in (.080, .090, .085)], at[3], .22, .33, .38, .022, 95, .045)
    _lay(S, [fish(rng, "bass", b) for b in (-.03, .05)], at[4], w - .02, .42, .086, 84, z=.022, lean=0)
    o = [oyster(rng) for _ in range(4)]
    for j in range(4):
        for i in range(3):
            o[int(rng.integers(4))].put(at[5] + (i - 1) * .115 + .03 * (j % 2) - .015, .075 + j * .108, .020, (float(rng.normal(0, 5)), float(rng.normal(0, 5)), 90 + float(rng.normal(0, 25))))
    lemon = lemons()
    for x, y in ((at[5] - .17, .10), (at[5] - .16, .30), (at[2] + .17, .06), (at[3] - .19, .40), (at[1] + .20, .05)):
        lemon.put(x, y, .015, (float(rng.uniform(-30, 30)), 0, float(rng.uniform(0, 360))))
    hedge = parsley(rng, .46)
    for k in range(n):
        hedge.put(-W / 2 + k * w, .25, .018, 90)
    for x, say in zip(at, ("Mackerel", "Snapper", "Salmon", "Prawns", "Sea Bass", "Oysters")):
        card(rng, .095, .062, say, .040).put(x + rng.uniform(-.08, .08), .012, .012, float(rng.normal(0, 4)))
    _slope(S, (), 31)


def fish_tall(S):
    """A steep bank of ice with the great ones on it, and crabs along its top."""
    S.floor()
    rng, W = S.rng, S.wide
    ice(S, 0, W, .68, .012, 0, 1700)
    big = {k: [fish(rng, k, b) for b in (.03, -.03)] for k in ("salmon", "cod", "bonito")}
    x = [-.80, 0, .80]
    for k, (kind, step) in enumerate((("salmon", .142), ("bonito", .145), ("cod", .122))):
        for i in range(round(.58 / step)):
            big[kind][i % 2].put(x[k] + .03 * (-1) ** i, .605 - i * step - .07, .022 + .004 * i, (0, 0, 9 + float(rng.normal(0, 2))), 1.0)
    hedge = parsley(rng, .60)
    for q in (-1.2, -.40, .40):
        hedge.put(q, .32, .014, 90)
    _slope(S, (), 47)
    lift = bpy.data.objects["slope"]
    lift.location = (0, .06, .42)
    before = set(S.goods.objects)
    _front(S, .40, .04)
    block("lip", (W, .014, .05), paint("steel", (.55, .55, .56), .3, metal=1), .002, (0, .045, .415))
    block("top", (W, .20, .03), paint("marble", (.66, .66, .65), .15, coat=.5), .003, (0, .62, .915))
    c, l, box = crab(rng), lobster(rng), tray(.34, .17, .075)
    s, lemon = [scallop(rng) for _ in range(2)], lemons()
    for k in range(3):
        q = -W / 2 + k * W / 3
        c.put(q + .13, .60, .945, (24, 0, float(rng.normal(0, 8))), 1.05)
        l.put(q + .37, .62, .945, (32, 0, float(rng.normal(0, 6))), .85)
        box.put(q + .62, .62, .93, (10, 0, 0))
        if k == 1:
            for i in range(9):
                s[i % 2].put(q + .50 + (i % 5) * .060, .60 + .03 * (i // 5), .985 + .045 * (i // 5), (66, 0, float(rng.normal(0, 8))), .85)
        else:
            for i in range(14):  # two rows, and four in the hollows between
                r = min(i // 5, 2)
                lemon.put(q + .50 + (i - 5 * r) * .060 + .03 * (r == 2), (.575, .630, .602)[r], (.965, .975, 1.010)[r], (float(rng.uniform(-40, 40)), 0, float(rng.uniform(0, 360))))


def lemons() -> Thing:
    """Poly Haven's, as yellow as under a shop's lamp."""
    t = haven("lemon", .078)
    for o in everything(t.root):
        for m in (o.data.materials if o.type == "MESH" else ()):
            to = m.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
            was, more = to.links[0].from_socket, m.node_tree.nodes.new("ShaderNodeMixRGB")
            more.blend_type, more.inputs[0].default_value, more.inputs[2].default_value = "MULTIPLY", 1, (2.6, 2.3, 1.2, 1)
            m.node_tree.links.new(was, more.inputs[1])
            m.node_tree.links.new(more.outputs[0], to)
    return t


def smoked(rng) -> Thing:
    """Hung by the head, gold from the smoke."""
    f = fish(rng, "smoked").put()
    f.rotation_euler = (PI / 2, 0, 0)
    e = bpy.data.objects.new("hung", None)
    bpy.context.collection.objects.link(e)
    f.parent = e
    bpy.context.view_layer.update()
    e.rotation_euler = (0, PI / 2, 0)  # the snout down
    e.location = (0, .012, -.140)
    top = bpy.data.objects.new("top", None)
    bpy.context.collection.objects.link(top)
    e.parent = top
    return Thing(top, name="smoked")


def fish_wall(S):
    """White tiles with a band of blue, smoked fish on a rail, tins and jars, and a counter of ice."""
    rng, W = S.rng, S.wide
    white, blue = paint("tile", (.74, .76, .75), .12, coat=.7), paint("blue tile", (.018, .085, .20), .12, coat=.7)
    block("grout", (W + .02, .01, S.high + .4), paint("grout", (.42, .43, .42), .9), 0, (0, .425, S.high / 2))
    for m, rows in ((white, [j for j in range(17) if j not in (9, 10)]), (blue, (9, 10))):
        a = block("tile", (.146, .010, .071), m, .003, (0, 0, 0), 2)
        a.hide_render = True
        for j in rows:
            for i in range(20):
                o = a.copy()
                o.hide_render = False
                bpy.context.collection.objects.link(o)
                o.location = (-W / 2 + (i + .5 * (j % 2) + .25) * .15, .417, 1.02 + j * .075)
                o.rotation_euler = (float(rng.normal(0, .006)), 0, float(rng.normal(0, .006)))
    _rail(S, .28, 2.16)
    g = [smoked(rng) for _ in range(3)]
    for i in range(24):
        if i % 8 == 7:
            continue
        x = -W / 2 + (i + .5) * W / 24
        _hook(x, .28, 2.155)
        g[i % 3].put(x, .272, 2.115, float(rng.normal(0, 14)), float(rng.uniform(.95, 1.08)))
    shelf = paint("shelf", (.70, .70, .68), .3, coat=.4)
    block("board", (W, .20, .022), shelf, .002, (0, .30, 1.52))
    pots = [jar(rng, float(rng.uniform(.035, .046)), float(rng.uniform(.10, .15)), "sea") for _ in range(8)]
    tins = [tin(rng, .043, .045, "sea") for _ in range(4)] + [tin(rng, .050, .060, "sea") for _ in range(3)]
    oils = [bottle(rng, "wine", "sea", say=q) for q in ("White Wine", "Olive Oil", "Fish Sauce")]
    stock(S, 1.531, .30, pots + tins, depth=.16, back=.22, stack=.9)
    for z in (.14, .54):
        block("board", (W, .40, .025), shelf, .002, (0, .20, z - .0125))
    for k in range(3):
        block("post", (.028, .40, .90), shelf, .0015, (-W / 2 + W * k / 3, .1985, .45))
    block("back", (W, .01, .92), paint("back", (.44, .47, .48), .7), 0, (0, .40, .46))
    stock(S, .14, .37, oils + pots, stack=.6, depth=.32)
    stock(S, .54, .33, tins + tins + pots, stack=1, depth=.32)
    before = set(S.goods.objects)
    ice(S, 0, W, .40, .012, 0, 1100)
    lay = (("bream", .30, .118, 86), ("sardine", .30, .048, 80), ("mackerel", .30, .066, 84), ("snapper", .30, .125, 86))
    row, x = [0, 1, 2, 3, 0, 2, 1, 3], -W / 2
    kinds = [[fish(rng, k, b) for b in (0, .05)] for k, *_ in lay]
    for q in row:
        k, d, step, turn = lay[q]
        _lay(S, kinds[q], x + W / 16, W / 8 - .02, .34, step, turn, z=.020, rows=2 if k == "sardine" else 1)
        x += W / 8
    _slope(S, before, 24)
    [o for o in S.goods.objects if o.name.startswith("slope")][-1].location = (0, 0, .90)
    block("lip", (W, .012, .06), paint("steel", (.55, .55, .56), .3, metal=1), .002, (0, -.002, .895))


def fish_low2(S):
    """Shellfish, mostly: mussels, crabs, lobsters, squid, and slices of tuna."""
    S.floor()
    rng, W, n = S.rng, S.wide, 6
    ice(S, 0, W, .50, .015, 0, 1500)
    block("lip", (W, .012, .055), paint("steel", (.55, .55, .56), .3, metal=1), .002, (0, -.008, .010))
    w = W / n
    at = [-W / 2 + (k + .5) * w for k in range(n)]
    _heap(S, [mussel(rng, s) for s in (.058, .066, .062)], at[0], .23, .35, .42, .020, 170, .060, 60)
    c = crab(rng, .165)
    for i, (dx, y) in enumerate(((-.09, .13), (.10, .15), (-.09, .34), (.10, .36))):
        c.put(at[1] + dx, y, .018, (8, 0, float(rng.normal(0, 10))))
    t = [steak(rng, "tuna") for _ in range(3)]
    for j in range(5):
        for i in range(3):
            t[int(rng.integers(3))].put(at[2] + (i - 1) * .118, .40 - j * .076, .022 + .003 * j, (20, 0, float(rng.normal(0, 9))))
    l = lobster(rng, .33)
    for i in range(3):
        l.put(at[3] + (i - 1) * .125, .25 + .03 * (i % 2), .020 + .010 * (i % 2), (0, 0, float(rng.normal(0, 5))))
    q = [squid(rng, s) for s in (.25, .27)]
    for i in range(6):
        q[i % 2].put(at[4] + .02 * (-1) ** i, .43 - i * .068, .020 + .004 * (i % 2), (0, 0, 8 + float(rng.normal(0, 5))))
    s = [scallop(rng, z) for z in (.100, .110)]
    for j in range(4):
        for i in range(3):
            s[int(rng.integers(2))].put(at[5] + (i - 1) * .115 + .03 * (j % 2) - .015, .08 + j * .108, .018, (float(rng.normal(8, 5)), 0, 180 + float(rng.normal(0, 14))))
    lemon = lemons()
    for x, y in ((at[1] + .005, .035), (at[1], .25), (at[3] - .18, .42), (at[4] - .18, .06), (at[5] - .17, .44)):
        lemon.put(x, y, .015, (float(rng.uniform(-30, 30)), 0, float(rng.uniform(0, 360))))
    hedge = parsley(rng, .46)
    for k in range(n):
        hedge.put(-W / 2 + k * w, .25, .018, 90)
    for x, say in zip(at, ("Mussels", "Crab", "Tuna", "Lobster", "Squid", "Scallops")):
        card(rng, .095, .062, say, .040).put(x + rng.uniform(-.08, .08), .012, .012, float(rng.normal(0, 4)))
    _slope(S, (), 31)


def fish_tall2(S):
    """Boxes of fish on ice, tipped to the street, and a rail of smoked ones over them."""
    S.floor()
    rng, W = S.rng, S.wide
    _rail(S, .44, 1.12)
    g = [smoked(rng) for _ in range(3)]
    for i in range(20):
        x = -W / 2 + (i + .5) * W / 20
        _hook(x, .44, 1.115)
        g[i % 3].put(x, .432, 1.075, float(rng.normal(0, 14)), float(rng.uniform(.92, 1.02)))
    _front(S, .30, .10)
    wood = planks("box", (.50, .36, .20))
    n, w = 4, W / 4
    lay = [("flat", None, .115, 88), ("bream", None, .130, 86), ("sardine", None, .046, 82), ("cod", None, .105, 10)]
    for k, (kind, _, step, turn) in enumerate(lay):
        before = set(S.goods.objects)
        x = -W / 2 + (k + .5) * w
        tray(w - .03, .46, .10, wood).put(x, .235, -.075)
        ice(S, x, w - .06, .43, .010, .02, 330)
        some = [flat(rng, .36), flat(rng, .33)] if kind == "flat" else [fish(rng, kind, b) for b in (0, .05)]
        _lay(S, some, x, w - .08, .40, step, turn, z=.020, y0=.03, rows=2 if kind == "sardine" else 1)
        _slope(S, before, 42)
        [o for o in S.goods.objects if o.name.startswith("slope")][-1].location = (0, .10, .36)
    for k, say in enumerate(("Sole", "Bream", "Sardines", "Cod")):
        card(rng, .12, .08, say, .03).put(-W / 2 + (k + .5) * w + rng.uniform(-.1, .1), .055, .33, float(rng.normal(0, 4)))
