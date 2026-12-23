"""The camera: where it stands, how it is turned, how wide it sees.

Pose = position in world metres, yaw (compass bearing), pitch (up), roll (clockwise), and a vertical field of view.
Pixels are measured from the photo's top left corner; a photo cut from a larger frame keeps its true centre in (cx, cy).
"""

from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np


@dataclass
class Camera:
    width: float
    height: float
    x: float = 0.0
    y: float = 1.6
    z: float = 0.0
    yaw: float = 0.0
    pitch: float = 0.0
    roll: float = 0.0
    f: float = 1000.0  # pixels
    cx: float | None = None
    cy: float | None = None
    k1: float = 0.0  # radial distortion, on coordinates divided by f
    kx: float = 0.0  # its perspective straightened by hand: how much the picture grows toward one side, and toward its top
    ky: float = 0.0

    def __post_init__(self):
        self.cx = self.width / 2 if self.cx is None else self.cx
        self.cy = self.height / 2 if self.cy is None else self.cy

    @property
    def vfov(self) -> float:
        return math.degrees(2 * math.atan(self.height / 2 / self.f))

    @property
    def hfov(self) -> float:
        return math.degrees(2 * math.atan(self.width / 2 / self.f))

    @property
    def position(self) -> np.ndarray:
        return np.array([self.x, self.y, self.z])

    def scaled(self, width: float) -> "Camera":
        s = width / self.width
        return replace(self, width=self.width * s, height=self.height * s, f=self.f * s, cx=self.cx * s, cy=self.cy * s)

    def rotation(self) -> np.ndarray:
        """Columns are the camera's right, up and back in the world."""
        return rotation(self.yaw, self.pitch, self.roll)

    def project(self, P: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Pixels of world points (n, 3), and their depth along the view (behind the camera is negative)."""
        v = (np.asarray(P, float) - self.position) @ self.rotation()
        d = -v[:, 2]
        q = np.where(np.abs(d) < 1e-6, 1e-6, d)
        a, b = v[:, 0] / q, v[:, 1] / q
        if self.k1:
            k = 1 + self.k1 * np.minimum(a * a + b * b, 4)
            a, b = a * k, b * k
        if self.kx or self.ky:
            k = np.maximum(1 + self.kx * a + self.ky * b, 0.05)
            a, b = a / k, b / k
        return np.column_stack([self.cx + self.f * a, self.cy - self.f * b]), d

    def rays(self, px: np.ndarray) -> np.ndarray:
        """Unit directions in the world through pixels (n, 2)."""
        px = np.atleast_2d(np.asarray(px, float))
        a, b = (px[:, 0] - self.cx) / self.f, -(px[:, 1] - self.cy) / self.f
        if self.kx or self.ky:
            k = np.maximum(1 - self.kx * a - self.ky * b, 0.05)
            a, b = a / k, b / k
        if self.k1:
            u, v = a, b
            for _ in range(8):
                k = 1 + self.k1 * (u * u + v * v)
                u, v = a / k, b / k
            a, b = u, v
        d = np.column_stack([a, b, -np.ones(len(a))]) @ self.rotation().T
        return d / np.linalg.norm(d, axis=1, keepdims=True)

    def pose(self) -> dict:
        """What the viewer reads."""
        return dict(position=[round(float(v), 3) for v in (self.x, self.y, self.z)], yaw=round(float(self.yaw) % 360, 4), pitch=round(float(self.pitch), 4),
                    roll=round(float(self.roll), 4), vfov=round(self.vfov, 4), shift=[round((self.cx - self.width / 2) / self.width, 5), round((self.cy - self.height / 2) / self.height, 5)])


def rotation(yaw: float, pitch: float, roll: float) -> np.ndarray:
    a, b, c = math.radians(-yaw), math.radians(pitch), math.radians(-roll)
    ca, sa, cb, sb, cc, sc = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(c), math.sin(c)
    Y = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])
    X = np.array([[1, 0, 0], [0, cb, -sb], [0, sb, cb]])
    Z = np.array([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]])
    return Y @ X @ Z


def undistort(image: np.ndarray, cam: Camera) -> np.ndarray:
    """The photo with its lens's bending taken out, on the same pixel grid."""
    import cv2
    h, w = image.shape[:2]
    c = cam.scaled(w)
    u, v = np.meshgrid(np.arange(w) + 0.5, np.arange(h) + 0.5)
    a, b = (u - c.cx) / c.f, (v - c.cy) / c.f
    k = 1 + cam.k1 * (a * a + b * b)
    return cv2.remap(image, (a * k * c.f + c.cx - 0.5).astype(np.float32), (b * k * c.f + c.cy - 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def unstraighten(cam: Camera) -> tuple[Camera, "callable"]:
    """What the lens itself saw of a photo whose perspective was straightened afterwards: the camera of the largest picture of the same shape that fits
    in it, and what turns the photo, or anything drawn on it, into that picture."""
    import cv2
    from scipy.optimize import linprog
    w, h = cam.width, cam.height
    level = replace(cam, yaw=0, pitch=0, roll=0, k1=0.0)
    d = level.rays(np.array([[0, 0], [w, 0], [w, h], [0, h]], float))
    q = np.column_stack([d[:, 0] / -d[:, 2], -d[:, 1] / -d[:, 2]])  # right and down, clockwise
    e = np.roll(q, -1, 0) - q
    n = np.column_stack([e[:, 1], -e[:, 0]])  # outward
    best = linprog([0, 0, -1], A_ub=np.column_stack([n, np.abs(n) @ [w / h, 1]]), b_ub=(n * q).sum(1), bounds=[(None, None)] * 2 + [(0, None)])
    x, y, tall = best.x
    f = h / 2 / tall
    out = replace(cam, f=f, cx=w / 2 - x * f, cy=h / 2 - y * f, kx=0.0, ky=0.0)

    def turn(image: np.ndarray, how: int | None = None) -> np.ndarray:
        H, W = image.shape[:2]
        k = W / w
        u, v = np.meshgrid((np.arange(W) + 0.5) / k, (np.arange(H) + 0.5) / k)
        px = level.project(replace(out, yaw=0, pitch=0, roll=0, x=level.x, y=level.y, z=level.z, k1=0.0).rays(np.column_stack([u.ravel(), v.ravel()])) + level.position)[0]
        a, b = (px * k - 0.5).astype(np.float32).reshape(H, W, 2).transpose(2, 0, 1)
        one = lambda v: cv2.remap(v, a, b, cv2.INTER_CUBIC if how is None else how, borderMode=cv2.BORDER_REPLICATE)
        return one(image) if image.ndim == 2 or image.shape[2] < 5 else np.dstack([one(np.ascontiguousarray(v)) for v in image.transpose(2, 0, 1)])
    return out, turn
