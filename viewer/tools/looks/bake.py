"""python bake.py HUES.npz KEY.npz: writes photocopy/looks.npz, what photocopy/looks.py holds a picture against.

Both files hold what the network made of pictures that somebody looked at (`seen`, one row a picture), and what they saw. HUES.npz: `hue`, the paints that fit, separated by commas, or nothing where
it could not be told; from it comes how much the network's own words for a color count. KEY.npz: `clear`, whether a house was to be made out at all, `wall`, `roof` and `sort`, one of
photocopy/looks.py's answers each, and `town`; from it comes one plane for every answer. The keys themselves are not in this repository: their pictures are other people's, of exact places.
Needs torch, transformers and scikit-learn, which the tool itself does not."""
import sys
from pathlib import Path

import numpy as np
import torch
from scipy.optimize import minimize
from sklearn.decomposition import PCA
from sklearn.linear_model import LogisticRegression
from transformers import AutoModel, AutoTokenizer

ROOT = Path(__file__).parents[3]
sys.path.insert(0, str(ROOT))
from photocopy.almanac import PAINTS  # noqa: E402
from photocopy.looks import ROOFS, SORTS, WALLS  # noqa: E402

HUES = ("white", "cream", "yellow", "orange", "pink", "red", "brown", "tan", "grey", "black", "green", "blue")
ASK = {"hue": [[f"a building with {c} walls", f"a {c} house"] for c in HUES]}
# which of them make each of ours
TO = {"hue": [[HUES.index("grey" if c == "pale grey" else c)] for c in PAINTS]}
OURS = {"hue": PAINTS}
HEADS = {"wall": WALLS, "roof": ROOFS, "sort": SORTS}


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


def unit(E: np.ndarray) -> np.ndarray:
    return E / np.linalg.norm(E, axis=1, keepdims=True)


def heads(E: np.ndarray, K: dict) -> dict[str, np.ndarray]:
    """For each answer a direction in what the network says of a picture, and where it starts; and the log of how common each answer is among the key's pictures."""
    out, P = {}, PCA(96, random_state=0).fit(E)
    Z, clear = P.transform(E) * 8, K["clear"].astype(bool)

    def plane(z, y, n):
        m = LogisticRegression(C=.3, max_iter=1000).fit(z, y)
        W, b = np.zeros((n, z.shape[1])), np.full(n, -9.)  # (an answer that nobody gave is not to be had)
        if len(m.classes_) == 2 and n == 2:
            W[1], b[1], b[0] = m.coef_[0], m.intercept_[0], 0
        else:
            W[m.classes_], b[m.classes_] = m.coef_, m.intercept_
        W = 8 * W @ P.components_
        return W, b - W @ P.mean_
    W, b = plane(Z, clear.astype(int), 2)
    out["house_head"], out["house_bias"] = W[1:], b[1:]
    for q, of in HEADS.items():
        y = np.array([of.index(a) for a in K[q][clear]])
        out[f"{q}_head"], out[f"{q}_bias"] = plane(Z[clear], y, len(of))
        out[f"{q}_usual"] = np.log(np.bincount(y, minlength=len(of)) / len(y) + .02)
    return {k: v.astype(np.float32) for k, v in out.items()}


def main(hues: str, key: str) -> None:
    K, out = np.load(hues), phrases()
    E = unit(K["seen"])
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
    K = dict(np.load(key))
    out |= heads(unit(K["seen"]), K)
    np.savez_compressed(ROOT / "photocopy" / "looks.npz", **{k: v.astype(np.float16) if v.ndim == 2 and v.dtype == np.float32 else v for k, v in out.items()})


if __name__ == "__main__":
    main(*sys.argv[1:3])
