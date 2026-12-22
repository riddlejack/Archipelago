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
        return np.column_stack([self.cx + self.f * a, self.cy - self.f * b]), d

    def rays(self, px: np.ndarray) -> np.ndarray:
        """Unit directions in the world through pixels (n, 2)."""
        px = np.atleast_2d(np.asarray(px, float))
        a, b = (px[:, 0] - self.cx) / self.f, -(px[:, 1] - self.cy) / self.f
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
