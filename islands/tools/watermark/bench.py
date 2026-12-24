"""Robustness and invisibility bench for the watermark, on Jack's own photographs.

    python tools/watermark/bench.py --out tools/watermark/results/bench.json [--photos id,id] [--methods riddlemark,dwtDct]

For each photograph: read the source (read-only), mark it at full resolution the way the pipeline
hook does, then make every rendition the site makes (pipeline/renditions.py: LANCZOS to each width,
AVIF and WebP at the site's settings) and a set of attacks on top, and decode each one blind (the
decoder is told nothing about the transform). Records PSNR/SSIM of the mark, whether the signature
was found, whether the payload verified, and the raw bit error rate of the coded bits.

The comparison method is the invisible-watermark library's DWT-DCT and DWT-DCT-SVD (the scheme
Stable Diffusion shipped), embedding the same 48 bits. It needs `pip install --no-deps
invisible-watermark PyWavelets`; its torch-only RivaGAN module is stubbed out.

Writes numbers only. No image leaves this process.
"""

import argparse
import io
import json
import os
import sys
import time
import types
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageCms, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from pipeline import paths, renditions as R  # noqa: E402
from pipeline import watermark as wm  # noqa: E402

BENCH_KEY = bytes.fromhex("5a" * 32)  # a throwaway key: the bench never needs Jack's
PHOTOS = [
    "wyoming-20250808-001",  # river bend, big sky, 8064 wide
    "wyoming-20250811-003",  # rays over the Grand Teton, small 2160 source
    "abisko-20250324-012",  # aurora over a lone tree, night
    "abisko-20250322-007",  # cracks in lake ice, flat whites
    "abisko-20250324-002",  # white sled dog, portrait
    "hallstatt-apr-20250428-001",  # village reflected, smooth water
    "hallstatt-feb-20250224-004",  # boat on black water, portrait, dark
    "rome-first-20250414-001",  # the dome from below, architecture
    "jerusalem-20250207-007",  # the priest, portrait
    "morocco-20250403-002",  # dunes, smooth sand
    "australia-20260317-009",  # two stacks in a turquoise sea, wide
    "athens-meteora-20250504-001",  # Meteora in haze
    "mallorca-20250406-001",  # the lighthouse
    "hallstatt-feb-20250225-007",  # iPhone HEIC
    "australia-20260320-005",  # fog in a valley, very flat
    "morocco-20250403-017",  # 3.2:1 panorama
]


def photo_meta():
    doc = json.loads(paths.DEFAULT_CONTENT_OUT.read_text())
    return {p["id"]: p for p in doc["photos"]}


def load_source(meta):
    return R.load_srgb(paths.source_path(paths.DEFAULT_ARCHIVE, meta["file"]))


def encode(im, fmt, **kw):
    b = io.BytesIO()
    if fmt == "avif":
        im.save(b, "AVIF", **R.AVIF_OPTS)
    elif fmt == "webp":
        im.save(b, "WEBP", **({**R.WEBP_OPTS, **kw}))
    elif fmt == "jpeg":
        im.save(b, "JPEG", quality=kw.get("q", 85), subsampling=kw.get("sub", 2))
    elif fmt == "png":
        im.save(b, "PNG", **kw)
    b.seek(0)
    return Image.open(b)


def as_rgb(im):
    return im.convert("RGB")


def resize_w(im, w, f=Image.Resampling.LANCZOS):
    return im.resize((w, max(1, round(im.height * w / im.width))), f)


def crop_frac(im, l, t, r, b):
    W, H = im.size
    return im.crop((round(l * W), round(t * H), round(W - r * W), round(H - b * H)))


_P3 = None


def to_display_p3_png(im):
    """What a macOS screenshot of an sRGB image on a P3 display is: P3 values, tagged, PNG."""
    global _P3
    if _P3 is None:
        p3 = Path("/System/Library/ColorSync/Profiles/Display P3.icc")
        _P3 = ImageCms.ImageCmsProfile(str(p3)) if p3.exists() else None
    if _P3 is None:
        return encode(im, "png")
    srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))
    out = ImageCms.profileToProfile(im, srgb, _P3, outputMode="RGB")
    b = io.BytesIO()
    out.save(b, "PNG", icc_profile=_P3.tobytes())
    b.seek(0)
    return Image.open(b)


def screenshot(im2200, css_w, dpr, border=(19, 9, 18, 12)):
    shown = im2200.resize((css_w * dpr, round(im2200.height * css_w * dpr / im2200.width)), Image.Resampling.BICUBIC)
    l, t, r, b = border
    canvas = Image.new("RGB", (shown.width + l + r, shown.height + t + b), (246, 245, 242))
    canvas.paste(shown, (l, t))
    return to_display_p3_png(canvas)


def insta(im, aspect=None, w=1080, q=78):
    if aspect:
        W, H = im.size
        if W / H > aspect:
            nw = round(H * aspect)
            im = im.crop(((W - nw) // 2, 0, (W - nw) // 2 + nw, H))
        else:
            nh = round(W / aspect)
            im = im.crop((0, (H - nh) // 2, W, (H - nh) // 2 + nh))
    return encode(resize_w(im, w, Image.Resampling.BICUBIC), "jpeg", q=q, sub=2)


def transforms(M, widths):
    """name -> (group, image). M is the marked full-resolution image."""
    out = {}
    W = M.width
    rend = {}
    for w in R.plan_widths(W, widths):
        r = M if w == W else resize_w(M, w)
        rend[w] = r
        out[f"site {w} avif"] = ("site", as_rgb(encode(r, "avif")))
        out[f"site {w} webp"] = ("site", as_rgb(encode(r, "webp")))
    ws = sorted(rend)
    big = max(w for w in ws if w <= 2200)
    mid = max(w for w in ws if w <= 1440)
    a_big = out[f"site {big} avif"][1]
    w_mid = out[f"site {mid} webp"][1]
    out["jpeg q85 (mid)"] = ("encode", as_rgb(encode(rend[mid], "jpeg", q=85)))
    out["recompress jpeg q70 (big avif)"] = ("recompress", as_rgb(encode(a_big, "jpeg", q=70)))
    out["recompress jpeg q50 (mid webp)"] = ("recompress", as_rgb(encode(w_mid, "jpeg", q=50)))
    out["recompress webp60 > jpeg60"] = ("recompress", as_rgb(encode(as_rgb(encode(a_big, "webp", quality=60)), "jpeg", q=60)))
    out["screenshot 1000css @2x, P3"] = ("screenshot", screenshot(a_big, 1000, 2))
    out["screenshot 700css @2x, P3"] = ("screenshot", screenshot(a_big, 700, 2))
    out["screenshot 1000css @1x, P3"] = ("screenshot", screenshot(a_big, 1000, 1))
    out["crop 5% asym > jpeg85"] = ("crop", as_rgb(encode(crop_frac(w_mid, .05, .02, .03, .07), "jpeg", q=85)))
    out["crop 10% asym > jpeg85"] = ("crop", as_rgb(encode(crop_frac(w_mid, .10, .04, .05, .12), "jpeg", q=85)))
    out["crop centre 80% > jpeg85"] = ("crop", as_rgb(encode(crop_frac(w_mid, .10, .10, .10, .10), "jpeg", q=85)))
    out["instagram 1080 wide"] = ("instagram", as_rgb(insta(a_big)))
    out["instagram 1:1 crop"] = ("instagram", as_rgb(insta(a_big, 1.0)))
    out["instagram 4:5 crop"] = ("instagram", as_rgb(insta(a_big, 0.8)))
    out["instagram 1.91:1 crop"] = ("instagram", as_rgb(insta(a_big, 1.91)))
    out["brightness +6%, contrast +10%"] = ("other", ImageEnhance.Contrast(ImageEnhance.Brightness(w_mid).enhance(1.06)).enhance(1.10))
    out["gaussian blur 1px (mid)"] = ("other", w_mid.filter(ImageFilter.GaussianBlur(1.0)))
    rng = np.random.default_rng(3)
    n = np.asarray(w_mid, np.float32) + rng.normal(0, 3, (w_mid.height, w_mid.width, 1))
    out["noise sigma 3 (mid)"] = ("other", Image.fromarray(np.clip(n, 0, 255).astype(np.uint8)))
    out["downscale to 320 wide, jpeg80"] = ("other", as_rgb(encode(resize_w(a_big, 320), "jpeg", q=80)))
    rot = w_mid.rotate(1.0, Image.Resampling.BICUBIC, expand=False)
    out["rotate 1 deg + crop"] = ("other", crop_frac(rot, .03, .03, .03, .03))
    return out


def ssim_y(a, b):
    from skimage.metrics import structural_similarity
    ya, yb = wm.luma(np.asarray(a)), wm.luma(np.asarray(b))
    return float(structural_similarity(ya, yb, data_range=255.0))


def psnr(a, b):
    d = np.asarray(a, np.float32) - np.asarray(b, np.float32)
    return float(10 * np.log10(255 ** 2 / max(float(np.mean(np.square(d, dtype=np.float64))), 1e-12)))


# ------------------------------------------------------------------ the comparison method

def _imwm():
    for name in ("torch", "onnx", "onnxruntime"):
        sys.modules.setdefault(name, types.ModuleType(name))
    from imwatermark import WatermarkDecoder, WatermarkEncoder
    return WatermarkEncoder, WatermarkDecoder


def imwm_embed(img, payload: bytes, method):
    Enc, _ = _imwm()
    e = Enc()
    e.set_watermark("bytes", payload)
    bgr = np.asarray(img)[:, :, ::-1].copy()
    out = e.encode(bgr, method)
    return Image.fromarray(np.clip(out[:, :, ::-1], 0, 255).astype(np.uint8))


def imwm_ber(img, payload: bytes, method):
    _, Dec = _imwm()
    d = Dec("bytes", len(payload) * 8)
    bgr = np.asarray(img.convert("RGB"))[:, :, ::-1].copy()
    try:
        got = d.decode(bgr, method)
    except Exception:
        return 0.5
    a = np.unpackbits(np.frombuffer(payload, np.uint8))
    b = np.unpackbits(np.frombuffer(bytes(got), np.uint8))[: len(a)]
    return float(np.mean(a != b))


# ------------------------------------------------------------------ per photo

def run_photo(args):
    pid, methods, known, cap, variant = args
    meta = photo_meta()[pid]
    t0 = time.time()
    src = load_source(meta)
    if cap and max(src.size) > cap:
        r = cap / max(src.size)
        src = src.resize((round(src.width * r), round(src.height * r)), Image.Resampling.LANCZOS)
    widths = [*paths.DEFAULT_WIDTHS, *R.load_extra_widths(paths.DEFAULT_RENDITIONS_CONFIG).get(pid, [])]
    res = {"id": pid, "size": list(src.size), "methods": {}}
    for method in methods:
        t = time.time()
        if method == "riddlemark":
            for k, v in (variant or {}).items():
                setattr(wm, k, v)
            M, rep = wm.embed(src, pid, BENCH_KEY, informed=(variant or {}).get("_informed", True))
            coded = 1.0 - 2.0 * wm.conv_encode(wm.info_bits(BENCH_KEY, pid))
            info = {"embed": rep.__dict__}
        else:
            payload = wm.info_bits(BENCH_KEY, pid)
            pbytes = np.packbits(payload.astype(np.uint8)).tobytes()
            M = imwm_embed(src, pbytes, method)
            info = {}
        info["embed_s"] = round(time.time() - t, 1)
        info["psnr_full"] = round(psnr(src, M), 2)
        info["ssim_full"] = round(ssim_y(src, M), 5)
        # what the site shows: the big rendition of marked vs unmarked, through the same encoder
        w = max(x for x in R.plan_widths(src.width, widths) if x <= 2200)
        u2, m2 = resize_w(src, w) if w < src.width else src, resize_w(M, w) if w < M.width else M
        info["psnr_2200_pre_encode"] = round(psnr(u2, m2), 2)
        info["ssim_2200_pre_encode"] = round(ssim_y(u2, m2), 5)
        ua, ma = as_rgb(encode(u2, "avif")), as_rgb(encode(m2, "avif"))
        info["psnr_2200_avif"] = round(psnr(ua, ma), 2)
        info["avif_vs_source_psnr"] = round(psnr(u2, ua), 2)
        rows = {}
        for name, (group, im) in transforms(M, widths).items():
            tt = time.time()
            if method == "riddlemark":
                d = wm.detect(im, BENCH_KEY, known)
                ber = 0.5
                if d.soft is not None:
                    ber = float(np.mean(np.sign(d.soft) != coded))
                rows[name] = {"group": group, "size": list(im.size), "found": bool(d.found), "sig_z": d.sig_z, "how": d.how,
                              "verified": bool(d.verified and d.photo_id in (None, pid) and d.id_hash == wm.id_hash(pid)),
                              "via": d.payload_how, "ber": round(ber, 4), "s": round(time.time() - tt, 2)}
            else:
                ber = imwm_ber(im, pbytes, method)
                rows[name] = {"group": group, "size": list(im.size), "ber": round(ber, 4), "verified": ber == 0.0}
        info["rows"] = rows
        info["total_s"] = round(time.time() - t, 1)
        res["methods"][method] = info
    # the null: the unmarked rendition must not read as marked
    if "riddlemark" in methods:
        ua = as_rgb(encode(resize_w(src, 1440) if src.width > 1440 else src, "webp"))
        d = wm.detect(ua, BENCH_KEY, known)
        res["null"] = {"found": bool(d.found), "sig_z": d.sig_z, "verified": bool(d.verified)}
    res["s"] = round(time.time() - t0, 1)
    print(f"{pid}: {res['s']}s", flush=True)
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--photos", default=",".join(PHOTOS))
    ap.add_argument("--methods", default="riddlemark,dwtDct,dwtDctSvd")
    ap.add_argument("--cap", type=int, default=0, help="shrink sources to this long side first (0: full size)")
    ap.add_argument("--jobs", type=int, default=8)
    ap.add_argument("--variant", default="{}", help="JSON of watermark module constants to override")
    a = ap.parse_args()
    known = [p for p in photo_meta()]
    jobs = [(p, a.methods.split(","), known, a.cap, json.loads(a.variant)) for p in a.photos.split(",")]
    with ProcessPoolExecutor(a.jobs) as ex:
        results = list(ex.map(run_photo, jobs))
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps({"variant": json.loads(a.variant), "cap": a.cap, "results": results}, indent=1,
                                      default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    summarize(results)


def summarize(results):
    methods = sorted({m for r in results for m in r["methods"]})
    for m in methods:
        rs = [r["methods"][m] for r in results if m in r["methods"]]
        print(f"\n== {m}: psnr full {np.mean([x['psnr_full'] for x in rs]):.2f} (min {min(x['psnr_full'] for x in rs):.2f}), "
              f"ssim full min {min(x['ssim_full'] for x in rs):.4f}, psnr 2200 pre-encode min {min(x['psnr_2200_pre_encode'] for x in rs):.2f}")
        names = []
        for x in rs:
            for n in x["rows"]:
                key = n if not n.startswith("site ") else "site " + ("<=2200 " if int(n.split()[1]) <= 2200 else ">2200 ") + n.split()[2]
                if n.startswith("site "):
                    key = f"site {n.split()[1]:>4s} {n.split()[2]}" if int(n.split()[1]) in (480, 960, 1440, 2200) else f"site extra {n.split()[2]}"
                if key not in names:
                    names.append(key)
        for key in names:
            vals = []
            for x in rs:
                for n, row in x["rows"].items():
                    k2 = n
                    if n.startswith("site "):
                        k2 = f"site {n.split()[1]:>4s} {n.split()[2]}" if int(n.split()[1]) in (480, 960, 1440, 2200) else f"site extra {n.split()[2]}"
                    if k2 == key:
                        vals.append(row)
            ber = np.mean([v["ber"] for v in vals])
            ver = np.mean([v["verified"] for v in vals])
            extra = ""
            if "found" in vals[0]:
                extra = f" found {np.mean([v['found'] for v in vals]):5.0%}  z {np.median([v['sig_z'] for v in vals]):5.1f}"
            print(f"  {key:36s} n={len(vals):2d}  BER {ber:.3f} (max {max(v['ber'] for v in vals):.3f})  verified {ver:5.0%}{extra}")
    nulls = [r["null"] for r in results if "null" in r]
    if nulls:
        print(f"\nnull (unmarked 1440 webp): found {sum(n['found'] for n in nulls)}/{len(nulls)}, "
              f"verified {sum(n['verified'] for n in nulls)}/{len(nulls)}, max z {max(n['sig_z'] for n in nulls):.1f}")


if __name__ == "__main__":
    main()
