"""Riddlemark command line: make the key, read a photograph, mark a test image.

    tools/watermark/wm keygen                      make the secret key (never overwrites one)
    tools/watermark/wm commitment                  the key's public commitment (safe to publish)
    tools/watermark/wm read PHOTO [PHOTO ...]      is it Jack's, and which photograph?
          --reveal OUT.png                         also draw the signature found in it
          --public                                 read only the public signature layer (no key)
          --json                                   machine-readable
    tools/watermark/wm mark IN OUT --id PHOTO_ID   mark one image by hand (the pipeline marks the site)
    tools/watermark/wm public-layer                the public layer as the reveal page embeds it (JSON)

Reading uses the key at ~/Documents/ChatGPT/Portfolio/watermark/riddlemark.key (or $RIDDLEMARK_KEY_FILE)
and the site's photograph ids (content/photography/content.json and absent-ids.json) to name the photo.
"""

import argparse
import json
import os
import secrets
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from pipeline import paths  # noqa: E402
from pipeline import watermark as wm  # noqa: E402


def known_ids():
    ids = []
    try:
        ids += [p["id"] for p in json.loads(paths.DEFAULT_CONTENT_OUT.read_text())["photos"]]
    except (FileNotFoundError, KeyError, json.JSONDecodeError):
        pass
    try:
        ids += [e["id"] for e in json.loads((paths.DEFAULT_CONTENT_OUT.parent / "absent-ids.json").read_text())["absent"]]
    except (FileNotFoundError, KeyError, json.JSONDecodeError):
        pass
    return sorted(set(ids))


def cmd_keygen(a):
    p = Path(a.out).expanduser() if a.out else wm.key_path()
    if p.exists():
        print(f"a key already exists at {p}; not touching it", file=sys.stderr)
        return 1
    p.parent.mkdir(parents=True, exist_ok=True)
    key = secrets.token_bytes(32)
    fd = os.open(p, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(key.hex() + "\n")
    print(f"key written to {p} (mode 600). Keep a copy somewhere safe: without it no mark can be verified.")
    print(f"commitment (safe to publish): {wm.key_commitment(key)}")
    return 0


def cmd_commitment(a):
    print(wm.key_commitment(wm.load_key()))
    return 0


def soften(sig: np.ndarray, sigma=0.7) -> np.ndarray:
    """A small Gaussian over the tile (it wraps, like the tile): each cell's evidence is weak, its
    neighbours' adds up, and the signature's strokes are wider than one cell."""
    r = np.arange(-3, 4)
    k = np.exp(-0.5 * (r / sigma) ** 2)
    k /= k.sum()
    x = sig.astype(np.float64)
    for ax in (0, 1):
        x = sum(w * np.roll(x, int(d), axis=ax) for w, d in zip(k, r))
    return x


def reveal_image(sig: np.ndarray, size=(960, 320)) -> Image.Image:
    """The folded, despread signature: ink bright on dark, softened and upscaled."""
    x = soften(sig)
    # black up to the 54th percentile, full light from the 95th (the ink is a third of the tile), and an
    # S-curve after upsampling so the strokes read as ink; the reveal page draws it the same way
    lo, hi = np.percentile(x, 54), np.percentile(x, 95)
    small = Image.fromarray(np.pad(x, 2, mode="wrap").astype(np.float32), "F")
    s = small.resize(((wm.TW + 4) * 8, (wm.TH + 4) * 8), Image.Resampling.BICUBIC)
    big = np.asarray(s.crop((16, 16, 16 + wm.TW * 8, 16 + wm.TH * 8)).resize(size, Image.Resampling.BILINEAR), np.float32)
    big = np.clip((big - lo) / max(hi - lo, 1e-9), 0, 1)
    big = big * big * (3 - 2 * big)
    warm = np.stack([18 + 237 * big, 16 + 214 * big ** 1.1, 14 + 170 * big ** 1.3], axis=-1)
    return Image.fromarray(np.clip(warm, 0, 255).astype(np.uint8), "RGB")


def cmd_read(a):
    key = None
    if not a.public:
        try:
            key = wm.load_key()
        except wm.KeyMissing as e:
            print(f"note: {e}; reading the public signature layer only", file=sys.stderr)
    ids = known_ids()
    out = []
    for f in a.files:
        d = wm.detect(f, key, ids)
        g = d.grid
        row = {
            "file": f,
            "size": list(d.image_size),
            "signature_found": d.found,
            "signature_z": d.sig_z,
            "grid": d.how,
            "chip_px": round(g.s, 2) if g else None,
            "proof": None if key is None else ("verified" if d.verified else "not found"),
            "owner": wm.NAME if d.verified else None,
            "photo_id": d.photo_id,
            "id_hash": f"{d.id_hash:06x}" if d.id_hash is not None else None,
            "decoded_by": d.payload_how or None,
        }
        out.append(row)
        if a.reveal and d.signature is not None:
            dest = Path(a.reveal)
            if len(a.files) > 1:
                dest = dest.with_name(f"{dest.stem}-{Path(f).stem}{dest.suffix}")
            reveal_image(d.signature).save(dest)
            row["reveal"] = str(dest)
        if not a.json:
            how = {"fast": "the grid as made", "trim": "inside a border", "sync": "found by autocorrelation",
                   "sweep": "found by a scale sweep", "forensic": "found with the key"}.get(d.how, d.how)
            print(f"{f}  ({d.image_size[0]}x{d.image_size[1]})")
            print(f"  signature: {'FOUND' if d.found else 'not found'}  (z = {d.sig_z}, {how})")
            if key is not None:
                if d.verified:
                    name = d.photo_id or f"unknown photograph, id hash {d.id_hash:06x}"
                    print(f"  proof:     VERIFIED  {wm.NAME}, {name}  ({'Viterbi' if d.payload_how == 'viterbi' else 'matched against the site list'})")
                else:
                    print("  proof:     not found")
            if row.get("reveal"):
                print(f"  reveal:    {row['reveal']}")
    if a.json:
        print(json.dumps(out, indent=1))
    return 0


def cmd_mark(a):
    key = wm.load_key()
    img = wm.load_srgb(a.input)
    m, rep = wm.embed(img, a.id, key)
    m.save(a.output, **({"quality": 95} if a.output.lower().endswith((".jpg", ".jpeg")) else {}))
    print(json.dumps(rep.__dict__))
    return 0


def public_layer_doc():
    """Everything the reveal page needs to read the signature layer: no key, nothing secret."""
    pub = wm.public_layer()
    sig = json.loads(wm.SIGNATURE_FILE.read_text())
    pn_bits = np.packbits((pub.pn.ravel() < 0).astype(np.uint8)).tobytes().hex()
    return {"version": wm.VERSION, "name": wm.NAME, "TW": wm.TW, "TH": wm.TH, "NC": wm.NC,
            "pn": pn_bits, "sign": sig["bits"], "sign_sha256": sig["sha256"],
            "z": {"fast": wm.Z_FAST, "trim": wm.Z_FAST + 0.5, "search": wm.Z_SWEEP}}


def cmd_public_layer(a):
    print(json.dumps(public_layer_doc(), separators=(",", ":")))
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="wm", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    k = sub.add_parser("keygen")
    k.add_argument("--out")
    k.set_defaults(fn=cmd_keygen)
    sub.add_parser("commitment").set_defaults(fn=cmd_commitment)
    r = sub.add_parser("read")
    r.add_argument("files", nargs="+")
    r.add_argument("--reveal")
    r.add_argument("--public", action="store_true")
    r.add_argument("--json", action="store_true")
    r.set_defaults(fn=cmd_read)
    m = sub.add_parser("mark")
    m.add_argument("input")
    m.add_argument("output")
    m.add_argument("--id", required=True)
    m.set_defaults(fn=cmd_mark)
    sub.add_parser("public-layer").set_defaults(fn=cmd_public_layer)
    a = ap.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    sys.exit(main())
