"""Where in an area an outdoor photo was taken: the best few spots, in seconds.

    python -m locate.find INDEX PHOTO [--near LAT,LON,METRES ...]
    python -m locate.find INDEX --serve 8130      POST /find with the photo as the body, ?near=lat,lon,metres (as often as needed)

First every photo of the area is asked how alike it is (a millisecond), then the best dozen have their points matched with the
photo's. Many people give their picture the place of what it shows, not of where they stood, so no single find is believed:
finds within 60 m of each other are one spot, and its place is their mean, by how many points agree. That is some tens of
metres. The exact camera is for whoever lines the photo up with the measured world."""

from __future__ import annotations

import argparse
import json
import time
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import cv2
import numpy as np
import torch

from .index import Index, spots
from .nets import Nets, picture
from .space import SURE, Space

LOOK = 12  # finds whose points are compared; twenty find no more
MOST = 512  # points of each photo in that comparison


def agree(a: dict, b: dict, m: np.ndarray) -> int:
    """How many matched points one camera turned and moved into the other could explain."""
    if len(m) < 8:
        return 0
    try:
        _, ok = cv2.findFundamentalMat(a["xy"][m[:, 0]], b["xy"][m[:, 1]], cv2.USAC_MAGSAC, 2.0 * max(a["size"].max() / 640, 1), 0.999, 5000)
    except cv2.error:  # OpenCV 5 gives up this way when all points lie on a line
        return 0
    return 0 if ok is None else int(ok.sum())


class Finder:
    def __init__(self, folder: str, nets: Nets | None = None):
        self.index, self.nets = Index(folder), nets or Nets()
        solved = Path(folder) / "space.npz"
        self.space = Space(solved) if solved.exists() else None
        self.place = self.index.place.copy()
        if self.space:  # where a photo's own camera was worked out, that is where it was taken, whatever it was given
            k = np.flatnonzero(self.space.model >= 0)
            self.place[k] = np.stack(self.space.place(self.space.at[k, 0].astype(float), self.space.at[k, 1].astype(float)), 1)
        self.pool = ThreadPoolExecutor(torch.get_num_threads() if self.nets.device == "cpu" else 1, initializer=torch.set_num_threads, initargs=(1,))

    def find(self, photo, near=None, but=None, look: int = LOOK) -> dict:
        t = [time.perf_counter()]
        im = picture(photo)
        small = im.copy()
        small.thumbnail((640, 640))
        alike = self.index.like(self.nets.fingerprint([small])[0], near, but)
        t.append(time.perf_counter())
        best = np.argsort(-alike)[:look]
        best = best[alike[best] > -9]
        if not len(best):
            return dict(spots=[], why="no photos of this area in the index")
        a = self.nets.points(small)
        a = {**a, "xy": a["xy"][:MOST], "d": a["d"][:MOST]}
        t.append(time.perf_counter())

        def one(i: int) -> tuple[int, np.ndarray]:
            b = self.index.points(i, MOST)
            m = self.nets.match(a, b)
            return agree(a, b, m), m

        got = list(self.pool.map(one, best))
        n = np.array([g[0] for g in got])
        t.append(time.perf_counter())
        camera = None
        if self.space:
            finds = [(i, g[1]) for i, g in zip(best, got)]
            here = {int(self.space.model[i]) for i, k in zip(best, n) if k >= SURE} - {-1}
            if here:  # photos whose own cameras are known: more of them make this one's firmer
                more = np.argsort(-np.where(np.isin(self.space.model, list(here)) & ~np.isin(np.arange(len(alike)), best), alike, -9))[:look]
                more = more[alike[more] > -9]
                finds += [(i, g[1]) for i, g in zip(more, self.pool.map(one, more))]
            camera = self.space.camera(a["xy"], a["size"], finds)
        t.append(time.perf_counter())
        out = []
        for s in spots(self.place[best], n, alike[best])[:5]:
            seen = sorted(s["members"], key=lambda k: -n[k])
            out.append(dict(
                lat=round(float(s["at"][0]), 6), lon=round(float(s["at"][1]), 6), spread=round(s["spread"]), weight=round(s["weight"]),
                points=int(n[seen[0]]), photos=[{**{k: self.index.photos[best[i]].get(k) for k in ("id", "page", "author", "license", "lat", "lon")}, "points": int(n[i]), "alike": round(float(alike[best[i]]), 3)} for i in seen[:5]],
            ))
        ms = np.diff(t) * 1000
        return dict(camera=camera, spots=out, seconds=round(t[-1] - t[0], 2), ms=dict(fingerprint=round(ms[0]), points=round(ms[1]), compare=round(ms[2]), camera=round(ms[3])), index=len(self.index))


def circle(text: str) -> tuple[float, float, float]:
    la, lo, r = map(float, text.split(","))
    return la, lo, r


def serve(finder: Finder, port: int) -> None:
    class Ask(BaseHTTPRequestHandler):
        def do_POST(self):
            u = urlparse(self.path)
            try:
                if u.path != "/find":
                    raise ValueError("ask /find")
                n = int(self.headers.get("content-length", 0))
                if not 0 < n < 60e6:
                    raise ValueError("send the photo as the body, less than 60 MB")
                code, d = 200, finder.find(BytesIO(self.rfile.read(n)), [circle(c) for c in parse_qs(u.query).get("near", [])])
            except Exception as e:  # noqa: BLE001  (whatever was sent, the next one still gets an answer)
                code, d = 400, dict(error=str(e))
            b = json.dumps(d, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def log_message(self, *a):  # nothing about anybody's photo is written down
            pass

    HTTPServer(("127.0.0.1", port), Ask).serve_forever()


def main() -> None:
    p = argparse.ArgumentParser(prog="python -m locate.find", description="Where in an area an outdoor photo was taken")
    p.add_argument("index")
    p.add_argument("photo", nargs="?")
    p.add_argument("--near", type=circle, action="append", metavar="LAT,LON,METRES")
    p.add_argument("--serve", type=int, metavar="PORT")
    o = p.parse_args()
    f = Finder(o.index)
    if o.serve:
        return serve(f, o.serve)
    if not o.photo:
        p.error("give a photo, or --serve PORT")
    print(json.dumps(f.find(o.photo, o.near), indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
