"""The road signs a photo shows, each on its own post and with its own face.

The map knows of no sign, and those the world makes up stand where a country's rules want them. In a photo a sign is easy to tell: a flat shape of one
strong colour, a square, a triangle or a disc, on a thin upright post. Its foot says how far off it is, that says how large it is, and its face is cut
out of the photo and laid square."""

from __future__ import annotations

import base64
import io
import math

import cv2
import numpy as np
from PIL import Image

LONG = 1600  # pixels across, at which shapes are looked for
LEAST = 26  # pixels a sign is across there
SIZES = .35, 1.7  # metres
FAR = 60.0
FACE = 256  # pixels its picture is across at most
THIN = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15))


def _shapes(image: np.ndarray) -> list[tuple[str, np.ndarray, float]]:
    """Each flat shape of one strong colour: what it is, its corners (from the top left with the clock) or for a disc those of the square round it, and how well it fits."""
    hsv = cv2.cvtColor(cv2.GaussianBlur(image, (0, 0), 1.0), cv2.COLOR_RGB2HSV)
    h, s, v = (hsv[..., i].astype(np.int16) for i in range(3))
    strong = (s > 110) & (v > 50)
    out = []
    for a, b in ((100, 125), (-8, 8), (17, 33), (62, 98)):  # blue, red, yellow, green
        on = strong & ((h >= a) & (h <= b) | (h - 180 >= a) & (h - 180 <= b))
        m = cv2.morphologyEx(on.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        # what it goes round is a part of it, and its post is none
        full = cv2.drawContours(np.zeros_like(m), cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1)
        for c in cv2.findContours(cv2.morphologyEx(full, cv2.MORPH_OPEN, THIN), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]:
            x, y, w, t = cv2.boundingRect(c)
            if min(w, t) < LEAST or max(w, t) > 5 * min(w, t) or max(w, t) > .45 * image.shape[1] or x < 2 or y < 2 or x + w > image.shape[1] - 2:
                continue
            hull = cv2.convexHull(c)
            area = cv2.contourArea(hull)
            if cv2.contourArea(c) < .93 * area:
                continue
            (cx, cy), r = cv2.minEnclosingCircle(hull)
            four = cv2.approxPolyDP(hull, .045 * cv2.arcLength(hull, True), True)[:, 0].astype(np.float32)
            if area > .9 * math.pi * r * r:
                out.append(("disc", np.array([[x, y], [x + w, y], [x + w, y + t], [x, y + t]], np.float32), area / (math.pi * r * r)))
            elif len(four) == 4 and area > .93 * (whole := abs(cv2.contourArea(cv2.boxPoints(cv2.minAreaRect(hull))))):
                d = four[:, 0] + four[:, 1]
                four = np.roll(four, -int(d.argmin()), 0)
                if (e := four[1] - four[0])[0] < abs(e[1]):  # (OpenCV goes round against the clock)
                    four = np.roll(four[::-1], 1, 0)
                tilt = [abs(q[1]) / max(abs(q[0]), 1) for q in (four[1] - four[0], four[2] - four[3])]
                lean = [abs(q[0]) / max(abs(q[1]), 1) for q in (four[3] - four[0], four[2] - four[1])]
                if max(lean) < .15 and max(tilt) < .6:
                    out.append(("rect", four, area / whole))
            elif len(three := np.asarray(cv2.minEnclosingTriangle(hull)[1], np.float32).reshape(-1, 2)) == 3 and area > .86 * cv2.contourArea(three) and .7 < w / t < 1.5:
                top = np.count_nonzero(c[:, 0, 1] < y + .15 * t) < np.count_nonzero(c[:, 0, 1] > y + .85 * t)
                out.append(("up" if top else "down", np.array([[x, y], [x + w, y], [x + w, y + t], [x, y + t]], np.float32), .9))
    return out


def _rim(image: np.ndarray, four: np.ndarray) -> np.ndarray:
    """The same corners, a pale border round the shape taken in."""
    mid, best = four.mean(0), four
    side = np.linalg.norm(four[1] - four[0])
    around = np.concatenate([four[i] + (four[(i + 1) % 4] - four[i]) * t for i in range(4) for t in np.linspace(.12, .88, 9)[:, None, None]]).reshape(-1, 2)
    for wide in np.arange(1, max(6, .12 * side)):
        p = around + (around - mid) / np.maximum(np.abs(around - mid).max(1, keepdims=True), 1) * (wide + 1)
        i = np.clip(np.round(p).astype(int), 0, np.array(image.shape[1::-1]) - 1)
        q = image[i[:, 1], i[:, 0]].astype(np.float32)
        if np.median(q.min(1)) < 150 or np.mean(q.min(1) > 130) < .75:
            if best is not four or wide > max(4, .06 * side):
                return best
        else:
            best = four + (four - mid) / np.abs(four - mid).max(1, keepdims=True) * wide
    return four  # (it goes on and on: that is the sky)


def _post(image: np.ndarray, cam, foot: np.ndarray, wide: float, tall: float) -> tuple[np.ndarray, float, np.ndarray] | None:
    """The post under the middle `foot` of a shape's lower edge: the pixel it ends at, how broad it is, and its colour."""
    down = cam.project(np.array([[cam.x, cam.y - .2, cam.z]]) + cam.rays(foot[None]) * 10)[0][0] - cam.project(np.array([[cam.x, cam.y, cam.z]]) + cam.rays(foot[None]) * 10)[0][0]
    down = down / np.linalg.norm(down)
    across = np.array([down[1], -down[0]])
    lab = cv2.cvtColor(cv2.GaussianBlur(image, (0, 0), .8), cv2.COLOR_RGB2LAB).astype(np.float32)
    s = np.linspace(-.42 * wide, .42 * wide, 2 * min(max(12, int(.42 * wide)), 60) + 1)
    step, best = s[1] - s[0], None

    def strip(lean: float) -> np.ndarray:
        """What lies under the shape, row by row, along a line that leans by so many pixels to the pixel."""
        t = np.arange(2, 7 * tall)
        P = foot + t[:, None, None] * (down + lean * across) + s[None, :, None] * across
        P = P[P[:, len(s) // 2, 1] < image.shape[0] - 1]
        return cv2.remap(lab, P[..., 0].astype(np.float32), P[..., 1].astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def beside(q: np.ndarray, a: int, b: int) -> np.ndarray:
        """How much its own colour differs from what is on either side of it, in each row."""
        own = q[:, a:b + 1].mean(1)
        return np.minimum(np.linalg.norm(own - q[:, a - 3], axis=1), np.linalg.norm(own - q[:, b + 3], axis=1))

    for lean in np.arange(-.04, .041, .01):
        q = strip(lean)[:int(1.2 * tall)]
        if len(q) < .7 * tall:
            return None
        q = q[int(.08 * tall):]  # (a bracket sits at its top)
        middle = np.median(q, 0)
        for half in range(max(1, round(.02 * wide / step)), round(.13 * wide / step) + 1):
            for m in range(half + 4, len(s) - half - 4):
                if abs(s[m]) > .25 * wide:
                    continue
                a, b = m - half, m + half
                off = beside(q, a, b)
                # one colour from edge to edge, and another beside it
                v = np.mean(off > 14) + .004 * min(np.median(off), 60) - .02 * middle[a:b + 1].std(0).sum() + .1 * half * step / wide
                if best is None or v > best[0]:
                    best = v, a, b, float(np.mean(off > 14)), lean
    if best is None or best[3] < .7:
        return None
    _, a, b, _, lean = best
    colour = np.median(strip(lean)[int(.1 * tall):int(tall), a:b + 1].reshape(-1, 3), 0)

    # it is followed down hand over hand, for a sign's own height tells its lean too roughly
    q, end, m, row = strip(lean), 0, float((a + b) // 2), max(6, int(.1 * tall))
    half, foot_at = (b - a) // 2, (a + b) // 2
    for t in range(0, len(q) - row // 2, row):
        some = q[t:t + row]
        best = None
        for by in (0, -1, 1, -2, 2):
            i = int(round(m)) + by
            if i - half - 3 < 0 or i + half + 3 >= len(s):
                continue
            like = np.linalg.norm((np.median(some[:, i - half:i + half + 1], 1) - colour)[:, 1:], axis=1)
            off = beside(some, i - half, i + half)
            v = float(np.mean((off > 10) & (like < 22))) + .005 * float(np.minimum(off, 40).mean()) - .01 * abs(by)
            if best is None or v > best[0]:
                best = v, i, float(np.mean((off > 10) & (like < 22)))
        if best is not None and best[2] > .5:
            end, m = t + len(some), .5 * m + .5 * best[1]
            foot_at = int(round(m))
        elif t > .25 * tall and t - end > .35 * tall:
            break
    if end < .7 * tall:
        return None
    colour = cv2.cvtColor(np.percentile(q[:end, a:b + 1].reshape(-1, 3), 60, axis=0).astype(np.uint8)[None, None], cv2.COLOR_LAB2RGB)[0, 0]
    return foot + end * (down + lean * across) + s[foot_at] * across, float((b - a + 1) * step), colour


def _where(w, cam, px: np.ndarray) -> np.ndarray | None:
    """The point of the ground a pixel shows, within FAR metres."""
    way = cam.rays(px[None])[0]
    t = np.arange(1.2, FAR, .1)
    P = np.array([cam.x, cam.y, cam.z]) + t[:, None] * way
    under = P[:, 1] <= w.height(P[:, 0], P[:, 2])
    return P[int(under.argmax())] if under.any() else None


def find(w, cam, image: np.ndarray) -> list[dict]:
    """The signs that stand on posts of their own: x, z, `yaw` it faces (radians from south toward east, as the page turns things), how high its middle is, its breadth and height in metres, its outline, its post's colour and breadth, and its face."""
    if image.ndim < 3:
        return []
    k = min(1.0, LONG / image.shape[1])
    small = cv2.resize(image, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else image
    c, out = cam.scaled(small.shape[1]), []
    for kind, four, _ in _shapes(small):
        four = _rim(small, four)
        foot, wide, tall = (four[2] + four[3]) / 2, float(np.linalg.norm(four[1] - four[0] + four[2] - four[3]) / 2), float(np.linalg.norm(four[3] - four[0] + four[2] - four[1]) / 2)
        if kind == "down":
            foot = foot - (0, .1 * tall)
        if (post := _post(small, c, foot, wide, tall)) is None:
            continue
        end = post[0]
        if end[1] > small.shape[0] - 3 or (at := _where(w, c, end)) is None:
            continue
        away = math.hypot(at[0] - c.x, at[2] - c.z)
        ray = c.rays(four.mean(0)[None])[0]
        mid = c.y + ray[1] / math.hypot(ray[0], ray[2]) * away
        deep = float(c.project(np.array([[at[0], mid, at[2]]]))[1][0])
        b, h, up = wide * deep / c.f, tall * deep / c.f, mid - float(w.height(at[0], at[2])[0])
        if not (SIZES[0] < max(b, h) < SIZES[1] and min(b, h) > .25 and .4 < up - h / 2 < 5):
            continue
        n = int(min(FACE, wide / k * 1.3))
        m = max(24, round(n * h / b))
        flat = cv2.warpPerspective(image, cv2.getPerspectiveTransform((four / k).astype(np.float32), np.array([[0, 0], [n, 0], [n, m], [0, m]], np.float32)), (n, m), flags=cv2.INTER_AREA)
        own = f"#{''.join(f'{int(v):02x}' for v in post[2])}"
        out.append(dict(x=round(float(at[0]), 2), z=round(float(at[2]), 2), yaw=round(math.atan2(c.x - at[0], c.z - at[2]), 4), y=round(float(up), 3), w=round(b, 3), h=round(h, 3), out=kind,
                        post=own, broad=round(float(np.clip(post[1] * deep / c.f, .04, .14)), 3), face=_uri(flat)))
    return out


def _uri(face: np.ndarray) -> str:
    f = io.BytesIO()
    Image.fromarray(face).save(f, "WEBP", quality=88, method=5)
    return "data:image/webp;base64," + base64.b64encode(f.getvalue()).decode()


def lay(w, ident: str, cam, image: np.ndarray, log=print) -> bool:
    """Keeps the photo's signs with the world; returns whether that changed anything."""
    kept = w.data.setdefault("posted", {})
    had, now = kept.pop(ident, None), find(w, cam, image)
    if now:
        kept[ident] = now
        log(f"  {len(now)} road sign{'s' if len(now) > 1 else ''} put up as the photo has {'them' if len(now) > 1 else 'it'}: " + ", ".join(f"{q['w']:.2f} m across, {math.hypot(q['x'] - cam.x, q['z'] - cam.z):.0f} m off" for q in now[:4]))
    return bool(had or now)
