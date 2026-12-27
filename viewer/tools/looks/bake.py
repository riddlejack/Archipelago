"""python bake.py KEY.npz: writes photocopy/looks.npz, the words that photocopy/looks.py asks a picture for, and what sets their odds right.

KEY.npz holds what the network made of each picture that somebody looked at (`seen`, one row a picture), and what they saw: `wall`, `hue`, `roof` and `sort`, the
answers of photocopy/looks.py that fit, separated by commas, or nothing where it could not be told. The key itself is not in this repository: its
pictures are other people's, of exact places. Needs torch and transformers, which the tool itself does not."""
import sys
from pathlib import Path

import numpy as np
import torch
from scipy.optimize import minimize
from transformers import AutoModel, AutoTokenizer

ROOT = Path(__file__).parents[3]
sys.path.insert(0, str(ROOT))
from photocopy.almanac import PAINTS  # noqa: E402
from photocopy.looks import ROOFS, SORTS, WALLS  # noqa: E402

HUES = ("white", "cream", "yellow", "orange", "pink", "red", "brown", "tan", "grey", "black", "green", "blue")
# question -> answers of the network, each with the phrases for it
ASK = {
    "house": [["a photo of a building facade", "a house seen from the street", "a street of buildings"],
              ["a photo of the sky", "trees and bushes hiding a house", "a dark blurry night photo", "a photo from inside a vehicle", "an upside-down photo", "a wall or fence with nothing behind it", "a road with cars and no building"]],
    "wall": [["a building with red brick walls", "a building with exposed brick walls"], ["a building with painted plaster walls", "a rendered stucco building"], ["a house with wooden siding", "a house with clapboard walls"],
             ["a building with cut stone walls", "an old stone building"], ["a building of bare concrete"], ["a building clad in metal panels"], ["a building with a glass curtain wall"]],
    "hue": [[f"a building with {c} walls", f"a {c} house"] for c in HUES],
    "roof": [["a building with a flat roof"], ["a house with a pitched gabled roof", "a building with a sloping tiled roof"]],
    "sort": [["an old building from the 19th century", "a historic town house", "a traditional old house", "a building from the 1900s with ornaments"],
             ["a modern apartment block with balconies", "a modern office building", "an apartment building from the 1960s", "a commercial building from the 1970s"],
             ["a modern suburban house", "a family house built in the 1980s", "a bungalow", "a small concrete house"]],
}
# which of them make each of ours
TO = {"wall": [[1, 4], [0], [2], [3], [5], [6]], "hue": [[HUES.index("grey" if c == "pale grey" else c)] for c in PAINTS], "roof": [[0], [1]], "sort": [[0], [1], [2]]}
OURS = {"wall": WALLS, "hue": PAINTS, "roof": ROOFS, "sort": SORTS}


def phrases(name: str = "google/siglip2-base-patch16-384") -> dict[str, np.ndarray]:
    T, M = AutoTokenizer.from_pretrained(name), AutoModel.from_pretrained(name).text_model.eval()
    out = {}
    for q, answers in ASK.items():
        said = [p if p.startswith("a photo") else f"This is a photo of {p}." for a in answers for p in a]
        with torch.inference_mode():
            z = M(input_ids=T(said, padding="max_length", max_length=64, truncation=True, return_tensors="pt")["input_ids"]).pooler_output.numpy()
        out[q] = (z / np.linalg.norm(z, axis=1, keepdims=True)).astype(np.float32)
        out[f"{q}_of"] = np.array([i for i, a in enumerate(answers) for _ in a], np.uint8)
    return out


def fit(X: np.ndarray, Y: np.ndarray) -> np.ndarray:
    """How much the network's odds count and what each answer is worth on top, by the pictures of the key; held near one half and nothing, for the key is small."""
    def cost(t):
        s = np.exp(t[0]) * X + t[1:]
        s = s - np.logaddexp.reduce(s, 1, keepdims=True)
        return -np.log((np.exp(s) * Y).sum(1) + 1e-9).sum() + (t[1:] ** 2).sum() + (t[0] + .7) ** 2
    return minimize(cost, np.r_[-.7, np.zeros(X.shape[1])], method="L-BFGS-B").x


def main(key: str) -> None:
    K, out = np.load(key), phrases()
    E = K["seen"] / np.linalg.norm(K["seen"], axis=1, keepdims=True)
    for q, to in TO.items():
        of = out[f"{q}_of"]
        s = 110 * np.stack([(E @ out[q][of == a].T).mean(1) for a in range(of.max() + 1)], 1)
        s = np.maximum(s - np.logaddexp.reduce(s, 1, keepdims=True), np.log(1e-4))
        X = np.stack([np.logaddexp.reduce(s[:, t], 1) for t in to], 1)
        Y = np.array([[a in str(w).split(",") for a in OURS[q]] for w in K[q]], float)
        k = Y.any(1)
        t = fit(X[k], Y[k])
        p = np.exp(t[0]) * X[k] + t[1:]
        p = np.exp(p - np.logaddexp.reduce(p, 1, keepdims=True))
        # (what is left after the usual share of each answer among the key's pictures is what a picture adds to a guess)
        out[f"{q}_fix"] = np.r_[t, np.log(p.mean(0) + .02)].astype(np.float32)
        out[f"{q}_to"] = np.array([[i in t_ for i in range(of.max() + 1)] for t_ in to], np.uint8)
        print(q, int(k.sum()), "pictures, right", round(float((Y[k][np.arange(k.sum()), p.argmax(1)] > 0).mean()), 2))
    np.savez_compressed(ROOT / "photocopy" / "looks.npz", **{k: v.astype(np.float16) if v.ndim == 2 and v.dtype == np.float32 else v for k, v in out.items()})


if __name__ == "__main__":
    main(sys.argv[1])
