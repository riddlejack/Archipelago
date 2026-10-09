"""Sand to sea island: the stone's relief and tone from two photographed CC0 sets, packed for the ground's material.

    pipeline/.venv/bin/python -m pipeline.island_sand_to_sea_stone [--size 1024] [--out <dir>]

The grown tile (island_sand_to_sea_rock.py) breaks into a network of tilted shards whose RMS slope is over 1, and laid
at three sizes it read as crumpled paper on the cliffs, the hamada and the cape's ground at 1:1 (round three). Two
photographed sets from site/public/_islands/_textures/ take its place (Poly Haven, CC0; the sources and authors are in
that folder's manifest.json):
  - Marble Cliff 03 (5.75 m a tile): a jointed limestone face in blocks and beds, for anything steep;
  - Worn Rock Natural 01 (2 m a tile): a weathered rock surface with fine pits and grit and no shards, for gentle
    ground, the hamada's pavement and the cape's tops.
Both are tileable; each is resampled on a wrapped canvas so it stays tileable at the packed size.

Writes (into site/public/_islands/sand-to-sea/ unless --out)
  stone.webp       lossless RGBA, a tangent-space normal for each set, as the grown tile's: x along the image's
                   columns and y DOWN its rows (the sets' OpenGL normals have y up the image, so y is negated),
                   0.5 + 0.5 n. R, G the cliff's x and y; B, A the worn rock's
  stone-tone.webp  lossless RGBA, tones to multiply a base colour by, 128 leaving it alone: R the cliff's luminance,
                   G the worn rock's (each about its own mean, its spread held to TONE_SPREAD), B and A their
                   ambient occlusion (the sets' arm.r, 255 open)
  stone.json       the sources, sizes and the RMS slope of each set as packed (the material scales by it)
Read with no flip and no colour conversion (data in every channel).
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TEX = ROOT / 'site/public/_islands/_textures'
OUT = ROOT / 'site/public/_islands/sand-to-sea'
SETS = {'cliff': 'marble_cliff_03', 'worn': 'worn_rock_natural_01'}
# the tone's spread (standard deviation of the multiplier): the photographs' own lighting and stains are in their
# diffuse maps, so only part of their contrast is kept as the stone's own variation
TONE_SPREAD = 0.11


def wrapped_resize(a: np.ndarray, size: int) -> np.ndarray:
    """A tileable image resampled to size x size, wrapped so its edges still meet."""
    h, w = a.shape[:2]
    pad = h // 8
    big = np.concatenate([a[-pad:], a, a[:pad]], axis=0)
    big = np.concatenate([big[:, -pad:], big, big[:, :pad]], axis=1)
    s = size / h
    chans = []
    for c in range(a.shape[2]):
        im = Image.fromarray(big[..., c].astype(np.float32), mode='F')
        im = im.resize((round(big.shape[1] * s), round(big.shape[0] * s)), Image.LANCZOS)
        chans.append(np.asarray(im))
    out = np.stack(chans, axis=-1)
    p = round(pad * s)
    return out[p:p + size, p:p + size]


def load(name: str, kind: str) -> np.ndarray:
    return np.asarray(Image.open(TEX / name / f'{kind}.webp').convert('RGB'), dtype=np.float32) / 255.0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--size', type=int, default=1024)
    ap.add_argument('--out', type=Path, default=OUT)
    a = ap.parse_args()
    n_pack, t_pack, facts = [], [], {}
    for key, name in SETS.items():
        nor = wrapped_resize(load(name, 'nor'), a.size)
        n = nor * 2 - 1
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
        n[..., 2] = np.maximum(n[..., 2], 0.05)
        x, y = n[..., 0], -n[..., 1]  # y down the rows
        slope = np.sqrt((x / n[..., 2]) ** 2 + (y / n[..., 2]) ** 2)
        n_pack += [x * 0.5 + 0.5, y * 0.5 + 0.5]
        diff = wrapped_resize(load(name, 'diff'), a.size)
        lum = (diff ** 2.2) @ np.array([0.2126, 0.7152, 0.0722])  # linear luminance
        rel = lum / lum.mean() - 1
        rel *= TONE_SPREAD / rel.std()
        t_pack.append(np.clip(0.5 * (1 + rel), 0, 1))
        arm = wrapped_resize(load(name, 'arm'), a.size)
        facts[key] = {
            'set': name, 'rmsSlope': round(float(np.sqrt((slope ** 2).mean())), 4),
            'meanAo': round(float(arm[..., 0].mean()), 4), 'toneSpread': TONE_SPREAD,
        }
        t_pack.append(arm[..., 0])
    t_pack = [t_pack[0], t_pack[2], t_pack[1], t_pack[3]]  # cliff tone, worn tone, cliff ao, worn ao
    to8 = lambda chans: (np.clip(np.nan_to_num(np.stack(chans, -1), nan=0.5), 0, 1) * 255 + 0.5).astype(np.uint8)
    a.out.mkdir(parents=True, exist_ok=True)
    Image.fromarray(to8(n_pack), 'RGBA').save(a.out / 'stone.webp', lossless=True, quality=100, method=6)
    Image.fromarray(to8(t_pack), 'RGBA').save(a.out / 'stone-tone.webp', lossless=True, quality=100, method=6)
    meta = {
        '$comment': 'Written by pipeline/island_sand_to_sea_stone.py; do not edit by hand.',
        'size': a.size, 'licence': 'CC0 1.0 (Poly Haven; authors in _textures/manifest.json)',
        'stone.webp': 'R,G cliff normal x, y (y down the rows); B,A worn rock normal x, y',
        'stone-tone.webp': 'R cliff tone, G worn rock tone (128 = x1); B cliff AO, A worn rock AO',
        'sets': facts,
    }
    (a.out / 'stone.json').write_text(json.dumps(meta, indent=1) + '\n')
    print(json.dumps(facts), {f: (a.out / f).stat().st_size for f in ('stone.webp', 'stone-tone.webp')})


if __name__ == '__main__':
    main()
