"""The three networks the search uses, all ready-made: MegaLoc (MIT) for the fingerprint of a whole photo, ALIKED (BSD-3) for
its points and LightGlue (Apache-2.0) to match two photos' points. Each is fetched once from where its makers publish it."""

from __future__ import annotations

import hashlib
import importlib.util
import os
import urllib.request
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageOps

HOME = Path(os.environ.get("LOCATE_MODELS", Path.home() / ".cache" / "photocopy-locate"))
FILES = {
    "megaloc.torch": ("https://github.com/gmberton/MegaLoc/releases/download/v1.0/megaloc.torch", "c6d01ea3ff7858175f66e2c25305585f9229aab809a3f248e9e42eb258383242"),
    "megaloc_model.py": ("https://raw.githubusercontent.com/gmberton/MegaLoc/main/megaloc_model.py", None),
    "aliked-n16.pth": ("https://raw.githubusercontent.com/Shiaoming/ALIKED/main/models/aliked-n16.pth", "5be8704840ed662d9d8c561bf7279c222092674e7eb05fd0feab94899e9d82f2"),
    "aliked_lightglue.pth": ("https://github.com/cvg/LightGlue/releases/download/v0.1_arxiv/aliked_lightglue.pth", "d975e965b105311a6143194852297dff4f02aea5cc2e10cecfed966ca0e22503"),
}
SIDE = 322  # the size MegaLoc is made for
LONG = 640  # the long side at which points are looked for
POINTS = 1024


def get(name: str) -> Path:
    p = HOME / name
    if not p.exists():
        url, sha = FILES[name]
        HOME.mkdir(parents=True, exist_ok=True)
        part = p.with_suffix(".part")
        urllib.request.urlretrieve(url, part)
        if sha and hashlib.file_digest(open(part, "rb"), "sha256").hexdigest() != sha:
            part.unlink()
            raise RuntimeError(f"{url} is not the file this was written for")
        part.replace(p)
    return p


def picture(src) -> Image.Image:
    """A photo the right way up, no larger than it is looked at."""
    im = src if isinstance(src, Image.Image) else Image.open(src)
    im.draft("RGB", (1600, 1600))  # a JPEG of 24 megapixels opens in a tenth of the time
    im = ImageOps.exif_transpose(im).convert("RGB")
    im.thumbnail((1600, 1600), Image.LANCZOS)
    return im


class Nets:
    def __init__(self, device: str | None = None):
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self._mega = self._points = self._glue = None

    def fingerprint(self, ims: list[Image.Image]) -> np.ndarray:
        if self._mega is None:
            spec = importlib.util.spec_from_file_location("megaloc_model", get("megaloc_model.py"))
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            sd = torch.load(get("megaloc.torch"), map_location="cpu", weights_only=True)
            m = mod.MegaLoc()
            m.load_state_dict({k.replace("backbone.model.", "backbone."): v for k, v in sd.items() if "mask_token" not in k})
            self._mega = m.eval().to(self.device)
        x = np.stack([np.asarray(im.resize((SIDE, SIDE), Image.BICUBIC)) for im in ims]).astype("f4") / 255
        x = torch.from_numpy((x - np.float32([0.485, 0.456, 0.406])) / np.float32([0.229, 0.224, 0.225])).permute(0, 3, 1, 2)
        with torch.inference_mode(), torch.autocast(self.device, dtype=torch.bfloat16):
            return self._mega(x.to(self.device)).float().cpu().numpy()

    def points(self, im: Image.Image) -> dict:
        """Up to a thousand points: `xy` in pixels of the photo, `d` what each looks like, best first."""
        if self._points is None:
            from lightglue import ALIKED
            seen = torch.hub.load_state_dict_from_url
            torch.hub.load_state_dict_from_url = lambda *a, **k: torch.load(get("aliked-n16.pth"), map_location="cpu", weights_only=True)
            try:
                self._points = ALIKED(max_num_keypoints=POINTS, detection_threshold=0.01).eval().to(self.device)
            finally:
                torch.hub.load_state_dict_from_url = seen
        x = torch.from_numpy(np.asarray(im).copy()).permute(2, 0, 1).float().to(self.device) / 255
        with torch.inference_mode():
            f = self._points.extract(x, resize=LONG)
        o = f["keypoint_scores"][0].argsort(descending=True).cpu()
        return dict(xy=f["keypoints"][0].cpu()[o].numpy(), d=f["descriptors"][0].cpu()[o].numpy(), size=np.array(im.size, "f4"))

    def match(self, a: dict, b: dict) -> np.ndarray:
        """Which point of `a` is which of `b`: n rows of two numbers."""
        if self._glue is None:
            from lightglue import LightGlue
            seen = torch.hub.load_state_dict_from_url
            torch.hub.load_state_dict_from_url = lambda *a, **k: torch.load(get("aliked_lightglue.pth"), map_location="cpu", weights_only=True)
            try:
                self._glue = LightGlue(features="aliked", depth_confidence=0.95, width_confidence=0.99).eval().to(self.device)
            finally:
                torch.hub.load_state_dict_from_url = seen
        f = [{"keypoints": torch.from_numpy(s["xy"][None]).to(self.device), "descriptors": torch.from_numpy(s["d"][None]).to(self.device), "image_size": torch.from_numpy(s["size"][None]).to(self.device)} for s in (a, b)]
        with torch.inference_mode():
            return self._glue({"image0": f[0], "image1": f[1]})["matches"][0].cpu().numpy()
