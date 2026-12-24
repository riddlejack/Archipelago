"""Riddlemark: an invisible, keyed watermark in the luminance of every rendition.

Two layers share one chip grid laid over the photograph (tools/watermark/README.md has the
measurements behind every choice here):

- the signature layer: a public pseudo-random chip pattern whose signs draw a 60x20 bitmap of
  Jack's signature. Folding the photograph's whitened luminance over the tile and multiplying by
  the public pattern makes the signature appear (the reveal page does exactly this). It also gives
  the decoder its grid: scale and offset after a crop or a screenshot.
- the proof layer: a pattern derived from a secret key kept outside the repository, carrying 48
  bits: 24 of sha256(photo id) and 24 of HMAC(key, "Jack Riddle" + id bits), convolutionally coded.
  Only the key can make a valid one, so a decoded, verified payload proves the copy came from him.

The chip grid scales with the photograph (NC chips across the square root of its area), so a
resize to any rendition width keeps the same chips, only smaller. The amplitude follows the local
texture at the chip's own scale, eroded so a skyline's edge does not spread marks into flat sky,
and the embedder measures what the decoder will see and spends extra amplitude only on the bits
the photograph itself pushes the wrong way (informed embedding). A PSNR floor is only a backstop:
the strength was chosen by eye at device pixels.

Only numpy and Pillow; the key file is read only when a mark is made or verified.
"""

from __future__ import annotations

import hashlib
import hmac
import io
import json
import os
from dataclasses import dataclass, field, replace
from pathlib import Path

import numpy as np
from PIL import Image, ImageCms, ImageOps

VERSION = 1
NAME = "Jack Riddle"
NC = 160  # chips across sqrt(width * height)
TW, TH = 60, 20  # tile, in chips (3:1, the shape of his signature; few enough cells that one photo can draw it)
W_SIG, W_PAY = 0.8, 0.6  # energy split between the layers (squares sum to 1); the signature gets more, so one
# photograph draws it, and the proof still decodes with room to spare
PSNR_FLOOR = 34.0  # dB: a backstop only. The gate is the eye at device pixels (tools/watermark/README.md)
ID_BITS, MAC_BITS = 24, 24
INFO_BITS = ID_BITS + MAC_BITS
_K = 7
_GENS = (0o133, 0o171, 0o165)
CODED_BITS = (INFO_BITS + _K - 1) * len(_GENS)  # 162

# amplitude model (luminance levels, 0-255): A_FLAT in flat areas, rising with chip-scale texture
# at slope k <= K_MAX (lowered per photograph to keep PSNR_FLOOR), never above A_MAX
A_FLAT, K_MAX, A_MAX = 0.3, 0.5, 5.0
SHAPE = 1.0  # 1: chips less their neighbourhood mean (see shape_chips); 0: raw chips
ISS_LAMBDA = 1.5  # host cancellation on the proof layer (0: plain spread spectrum)
ISS_KEEP = 0.75  # ...but never below this share of the plain texture slope (keeps the signature layer)

DEFAULT_KEY_FILE = Path.home() / "Documents" / "ChatGPT" / "Portfolio" / "watermark" / "riddlemark.key"
SIGNATURE_FILE = Path(__file__).resolve().parent / "config" / "watermark-signature.json"
_PUBLIC_SEED = b"riddlemark/v1/public"

_SRGB = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))


# ---------------------------------------------------------------- keys and streams

class KeyMissing(RuntimeError):
    pass


def key_path() -> Path:
    return Path(os.environ.get("RIDDLEMARK_KEY_FILE", str(DEFAULT_KEY_FILE))).expanduser()


def load_key(path: Path | None = None) -> bytes:
    p = Path(path) if path else key_path()
    try:
        raw = p.read_text().strip()
    except FileNotFoundError:
        raise KeyMissing(f"no watermark key at {p} (make one with tools/watermark/wm keygen)")
    key = bytes.fromhex(raw)
    if len(key) < 32:
        raise KeyMissing(f"{p}: key shorter than 32 bytes")
    return key


def key_commitment(key: bytes) -> str:
    """Safe to publish: proves later that this key existed when the commitment was published."""
    return hashlib.sha256(b"riddlemark-commitment|" + key).hexdigest()


def definition_hash() -> str:
    """Eight hex digits naming everything that shapes a mark (layers, strength, bitmap): the rendition cache's
    tag carries it, so re-tuning the mark re-encodes every rendition instead of reusing ones marked before."""
    sig = hashlib.sha256(SIGNATURE_FILE.read_bytes()).hexdigest()
    parts = (VERSION, NC, TW, TH, W_SIG, W_PAY, PSNR_FLOOR, A_FLAT, K_MAX, A_MAX, SHAPE, ISS_LAMBDA, ISS_KEEP, sig)
    return hashlib.sha256(json.dumps(parts).encode()).hexdigest()[:8]


def _stream(key: bytes, label: bytes, n: int) -> bytes:
    out = bytearray()
    i = 0
    while len(out) < n:
        out += hmac.new(key, label + i.to_bytes(4, "big"), hashlib.sha256).digest()
        i += 1
    return bytes(out[:n])


def _pm1(key: bytes, label: bytes, n: int) -> np.ndarray:
    bits = np.unpackbits(np.frombuffer(_stream(key, label, (n + 7) // 8), np.uint8))[:n]
    return (1.0 - 2.0 * bits).astype(np.float32)


def _perm(key: bytes, label: bytes, n: int) -> np.ndarray:
    r = np.frombuffer(_stream(key, label, 4 * n), ">u4").astype(np.int64)
    p = np.arange(n)
    for i in range(n - 1, 0, -1):  # Fisher-Yates
        j = int(r[i] % (i + 1))
        p[i], p[j] = p[j], p[i]
    return p


# ---------------------------------------------------------------- the two layers

@dataclass
class Public:
    pn: np.ndarray  # (TH, TW) +-1
    sign: np.ndarray  # (TH, TW) +-1, the signature bitmap (+1 ink)
    template: np.ndarray = field(init=False)

    def __post_init__(self):
        self.template = (self.pn * self.sign).astype(np.float32)


def public_layer() -> Public:
    sig = json.loads(SIGNATURE_FILE.read_text())
    bits = np.unpackbits(np.frombuffer(bytes.fromhex(sig["bits"]), np.uint8))[: TW * TH]
    sign = np.where(bits.reshape(TH, TW) > 0, 1.0, -1.0).astype(np.float32)
    pn = _pm1(_PUBLIC_SEED, b"sig-pn", TW * TH).reshape(TH, TW)
    return Public(pn=pn, sign=sign)


@dataclass
class Secret:
    key: bytes
    pn: np.ndarray  # (2 TH, 2 TW) +-1, over the block of 2x2 signature tiles
    bit_of: np.ndarray  # (2 TH, 2 TW) coded-bit index of each block chip


_QUADS = ((0, 0), (0, 1), (1, 0), (1, 1))
_SPLITS = (((0, 1), (2, 3)), ((0, 2), (1, 3)), ((0, 3), (1, 2)))


def secret_layer(key: bytes) -> Secret:
    """The proof layer repeats over a block of 2x2 signature tiles (it reads better with more chips
    per bit per repeat than the signature's tile has). Its chips come in pairs: the four chips of the
    block that fold onto one signature cell form two pairs, each pair one coded bit with opposite
    signs. So the proof layer adds nothing to any cell of the folded signature, and the signature
    layer adds nothing to any coded bit: neither biases the other."""
    n = TH * TW
    choice = np.frombuffer(_stream(key, b"riddlemark/v1/pay-pairs", n), np.uint8) % 3
    sgn = _pm1(key, b"riddlemark/v1/pay-pn", 2 * n)
    perm = _perm(key, b"riddlemark/v1/pay-perm", 2 * n)
    slot_bit = np.empty(2 * n, np.int64)
    slot_bit[perm] = np.arange(2 * n) % CODED_BITS
    pn = np.zeros((2 * TH, 2 * TW), np.float32)
    bit_of = np.zeros((2 * TH, 2 * TW), np.int64)
    for c in range(n):
        j, i = divmod(c, TW)
        for p, pair in enumerate(_SPLITS[choice[c]]):
            slot = 2 * c + p
            for q, sign in zip(pair, (1.0, -1.0)):
                qy, qx = _QUADS[q]
                pn[qy * TH + j, qx * TW + i] = sign * sgn[slot]
                bit_of[qy * TH + j, qx * TW + i] = slot_bit[slot]
    return Secret(key=key, pn=pn, bit_of=bit_of)


# ---------------------------------------------------------------- payload

def id_hash(photo_id: str) -> int:
    return int.from_bytes(hashlib.sha256(photo_id.encode()).digest()[:3], "big")


def mac(key: bytes, idh: int) -> int:
    msg = b"riddlemark/v1/mac|" + NAME.encode() + b"|" + idh.to_bytes(3, "big")
    return int.from_bytes(hmac.new(key, msg, hashlib.sha256).digest()[:3], "big")


def info_bits(key: bytes, photo_id: str) -> np.ndarray:
    idh = id_hash(photo_id)
    word = (idh << MAC_BITS) | mac(key, idh)
    return np.array([(word >> (INFO_BITS - 1 - i)) & 1 for i in range(INFO_BITS)], np.int64)


def _conv_tables():
    outs = np.zeros((64, 2, 3), np.int64)
    for st in range(64):
        for u in range(2):
            reg = (u << 6) | st
            for g, gen in enumerate(_GENS):
                outs[st, u, g] = bin(reg & gen).count("1") & 1
    return outs


_OUTS = _conv_tables()


def conv_encode(bits: np.ndarray) -> np.ndarray:
    st = 0
    out = []
    for u in list(bits) + [0] * (_K - 1):
        out.extend(_OUTS[st, u])
        st = ((u << 6) | st) >> 1
    return np.array(out, np.int64)


def viterbi(soft: np.ndarray) -> tuple[np.ndarray, float]:
    """soft: CODED_BITS values, positive for coded 0. Returns (info bits, path metric)."""
    y = np.asarray(soft, np.float64).reshape(-1, 3)
    sym = 1.0 - 2.0 * _OUTS  # (64, 2, 3)
    ns = np.arange(64)
    u_of = ns >> 5
    pa = (ns & 31) << 1
    pb = pa | 1
    metric = np.full(64, -np.inf)
    metric[0] = 0.0
    dec = np.zeros((len(y), 64), np.int8)
    for t in range(len(y)):
        bm = sym @ y[t]  # (64, 2)
        ca = metric[pa] + bm[pa, u_of]
        cb = metric[pb] + bm[pb, u_of]
        dec[t] = cb > ca
        metric = np.where(cb > ca, cb, ca)
    st = 0
    bits = []
    for t in range(len(y) - 1, -1, -1):
        bits.append(st >> 5)
        st = ((st & 31) << 1) | int(dec[t, st])
    bits = bits[::-1][:INFO_BITS]
    return np.array(bits, np.int64), float(metric[0])


# ---------------------------------------------------------------- image helpers

def load_srgb(path) -> Image.Image:
    """Any image file to an untagged sRGB RGB image (screenshots arrive in Display P3)."""
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    with Image.open(path) as src:
        im = ImageOps.exif_transpose(src)
        icc = src.info.get("icc_profile") or im.info.get("icc_profile")
        if im.mode not in ("RGB", "L", "RGBA", "LA", "P", "CMYK"):
            im = im.convert("RGB")
        if icc:
            prof = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            desc = (ImageCms.getProfileDescription(prof) or "").lower()
            if "srgb" not in desc:
                base = im.convert("CMYK" if im.mode == "CMYK" else "RGB")
                im = ImageCms.profileToProfile(base, prof, _SRGB, renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
                                               outputMode="RGB")
        im = im.convert("RGB")
        return Image.frombytes("RGB", im.size, im.tobytes())


def luma(rgb: np.ndarray) -> np.ndarray:
    a = rgb.astype(np.float32)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]


def _resize(a: np.ndarray, w: int, h: int, f=Image.Resampling.BICUBIC) -> np.ndarray:
    return np.asarray(Image.fromarray(np.ascontiguousarray(a, np.float32), mode="F").resize((w, h), f), np.float32)


def _box(a: np.ndarray, r: int) -> np.ndarray:
    k = 2 * r + 1
    c = np.pad(np.pad(a, r, mode="edge").astype(np.float64).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    return ((c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)).astype(np.float32)


def _minf(a: np.ndarray, r: int) -> np.ndarray:
    p = np.pad(a, r, mode="edge")
    return np.lib.stride_tricks.sliding_window_view(p, (2 * r + 1, 2 * r + 1)).min(axis=(2, 3))


# ---------------------------------------------------------------- geometry and chips

@dataclass
class Grid:
    s: float  # chip size in pixels (x)
    sy: float  # chip size in pixels (y)
    gx: int
    gy: int
    ox: float = 0.0  # pixel position of chip (0, 0)'s top-left corner
    oy: float = 0.0
    tx: int = 0  # position of chip (0, 0) in the 2x2-tile block (0 <= tx < 2 TW): the tile, and which
    ty: int = 0  # tile of the block, so which sign the proof layer has there (see parity)


def grid_for(w: int, h: int) -> Grid:
    s = float(np.sqrt(w * h) / NC)
    return Grid(s=s, sy=s, gx=int(np.ceil(w / s)), gy=int(np.ceil(h / s)))


def whiten_sd(v: np.ndarray, cov: np.ndarray):
    """Chip means to normalised residuals: each chip less its eight neighbours' mean, over local spread.

    Returns (z, sd, w): the residuals, the spread each was divided by, and the chips that count
    (three quarters or more inside the image)."""
    nb = (_box(v, 1) * 9 - v) / 8
    h = v - nb
    w = (cov > 0.75).astype(np.float32)
    sd = np.sqrt(np.maximum(_box(h * h * w, 2), 0) / np.maximum(_box(w, 2), 1e-3)) + 0.04
    return np.clip(h / sd, -3, 3) * w, sd, w


def whiten(v: np.ndarray, cov: np.ndarray) -> np.ndarray:
    return whiten_sd(v, cov)[0]


def tile_index(g: Grid):
    jj = (np.arange(g.gy)[:, None] + g.ty) % TH
    ii = (np.arange(g.gx)[None, :] + g.tx) % TW
    return np.broadcast_to(jj, (g.gy, g.gx)), np.broadcast_to(ii, (g.gy, g.gx))


def block_index(g: Grid):
    """Like tile_index, over the proof layer's block of 2x2 tiles."""
    jj = (np.arange(g.gy)[:, None] + g.ty) % (2 * TH)
    ii = (np.arange(g.gx)[None, :] + g.tx) % (2 * TW)
    return np.broadcast_to(jj, (g.gy, g.gx)), np.broadcast_to(ii, (g.gy, g.gx))


def parities(g: Grid):
    """The four grids that differ only in which tile of the 2x2 block chip (0, 0) sits in: a grid
    found from the signature layer alone knows its tile shift only modulo one tile."""
    for dy in (0, TH):
        for dx in (0, TW):
            yield replace(g, tx=(g.tx % TW) + dx, ty=(g.ty % TH) + dy)


def fold(z: np.ndarray, g: Grid, pattern: np.ndarray) -> np.ndarray:
    """Sum of z * pattern per tile position: (TH, TW)."""
    jj, ii = tile_index(g)
    out = np.zeros((TH, TW), np.float64)
    np.add.at(out, (jj, ii), z * pattern[jj, ii])
    return out


def bit_sums(z: np.ndarray, g: Grid, sec: Secret) -> np.ndarray:
    bj, bi = block_index(g)
    out = np.zeros(CODED_BITS, np.float64)
    np.add.at(out, sec.bit_of[bj, bi], z * sec.pn[bj, bi])
    return out


# ---------------------------------------------------------------- embedding

def _render_kernel():
    """How one chip's bicubic bump spreads into the area means of its neighbours (3x3)."""
    s = 8
    m = np.zeros((9, 9), np.float32)
    m[4, 4] = 1
    big = _resize(m, 9 * s, 9 * s)
    v = big.reshape(9, s, 9, s).mean(axis=(1, 3))
    return v[3:6, 3:6]


_KER = _render_kernel()


def _conv3(m: np.ndarray) -> np.ndarray:
    p = np.pad(m, 1)
    out = np.zeros_like(m)
    for dy in range(3):
        for dx in range(3):
            out += _KER[dy, dx] * p[dy:dy + m.shape[0], dx:dx + m.shape[1]]
    return out


def texture(Y: np.ndarray, s: float):
    """Texture at the chip's own scale on a grid of 4 cells per chip, eroded so an edge (a skyline, a
    roof) does not lend its contrast to the flat sky beside it; and a guard that fades the mark near
    black and white. Returns (T, guard) on that grid."""
    H, W = Y.shape
    q = s / 4.0
    gw, gh = max(16, int(round(W / q))), max(16, int(round(H / q)))
    Yg = _resize(Y, gw, gh, Image.Resampling.BOX)
    band = Yg - _box(Yg, 3)
    T = np.sqrt(np.maximum(_box(band * band, 3), 0))
    T = _box(_minf(T, 4), 3)
    guard = np.clip((np.minimum(Yg, 255 - Yg) + 2) / 10, 0.25, 1)
    return T, guard


def amplitude_grid(T, guard, k):
    return np.clip(A_FLAT + k * T, 0, A_MAX) * guard


def shape_chips(m: np.ndarray) -> np.ndarray:
    """Take out what the decoder throws away anyway (each chip's neighbourhood mean): the large,
    slow blotches that are the most visible part of a chip pattern."""
    if not SHAPE:
        return m
    return m - SHAPE * (_box(m, 1) * 9 - m) / 8


def _render(m: np.ndarray, g: Grid, W: int, H: int) -> np.ndarray:
    big = _resize(m, int(round(g.gx * g.s)), int(round(g.gy * g.s)))
    out = np.zeros((H, W), np.float32)
    hh, ww = min(H, big.shape[0]), min(W, big.shape[1])
    out[:hh, :ww] = big[:hh, :ww]
    return out


@dataclass
class EmbedReport:
    photo_id: str
    psnr: float  # dB, marked against unmarked, at the resolution marked
    k: float  # texture slope used (K_MAX unless the PSNR floor bound it)
    scale: float  # last-resort uniform scale for the PSNR floor (1 = not needed)
    sig_ok: float  # share of signature positions at their target sign (reference read, no processing)
    pay_ok: float  # share of coded bits at their target sign
    gains: tuple  # mean gain per layer


def embed_array(rgb: np.ndarray, photo_id: str, key: bytes, pub: Public | None = None, sec: Secret | None = None,
                seed: int = 0, informed: bool = True, psnr_floor: float = PSNR_FLOOR) -> tuple[np.ndarray, EmbedReport]:
    """Mark an sRGB uint8 array. The texture slope is the largest (up to K_MAX) that keeps the PSNR
    at or above the floor; flat areas get A_FLAT whatever the photograph."""
    pub = pub or public_layer()
    sec = sec or secret_layer(key)
    H, W = rgb.shape[:2]
    Y = luma(rgb)
    g = grid_for(W, H)
    jj, ii = tile_index(g)
    coded = 1.0 - 2.0 * conv_encode(info_bits(key, photo_id))
    lay1 = (W_SIG * pub.template[jj, ii]).astype(np.float32)
    bj, bi = block_index(g)
    lay2 = (W_PAY * sec.pn[bj, bi] * coded[sec.bit_of[bj, bi]]).astype(np.float32)

    T, guard = texture(Y, g.s)
    gh, gw = T.shape
    bo = sec.bit_of[bj, bi]
    pay_dir = (sec.pn[bj, bi] * coded[bo]).astype(np.float32)

    def psnr_of(m, k):
        P = _resize(m, g.gx * 4, g.gy * 4)[:gh, :gw]
        Aq = amplitude_grid(T, guard, k)
        return 10 * np.log10(255.0 ** 2 / (float(np.mean((Aq[:P.shape[0], :P.shape[1]] * P) ** 2)) + 0.125))

    def fit_k(m):
        if psnr_of(m, K_MAX) >= psnr_floor:
            return K_MAX
        lo, hi = 0.0, K_MAX
        for _ in range(12):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if psnr_of(m, mid) >= psnr_floor else (lo, mid)
        return lo

    m = shape_chips(lay1 + lay2)
    k = k_plain = fit_k(m)
    beta = np.zeros(CODED_BITS)
    if informed and ISS_LAMBDA > 0:
        # Host cancellation on the proof layer: measure, in the decoder's own domain, how far the
        # photograph (and the signature layer) pushes each coded bit away from its value, and add
        # back lam times that push along the bit's own chips, in proportion to the mask.
        vh, cov = chip_means(Y, g)
        w = (cov > 0.75).astype(np.float32)
        c0 = _KER[1, 1] - (_KER.sum() - _KER[1, 1]) / 8
        for _ in range(3):
            Aq = amplitude_grid(T, guard, k)
            Ac, _ = chip_means(_resize(Aq, W, H), g)
            v = vh + Ac * _conv3(shape_chips(lay1))
            z, sd, _ = whiten_sd(v, cov)
            push = bit_sums(z, g, sec) * coded
            S = np.zeros(CODED_BITS)
            np.add.at(S, bo, c0 * Ac / sd * w)
            beta_full = -ISS_LAMBDA * np.minimum(push, 0) / np.maximum(S, 1e-6)
            # the cancellation's energy comes out of the texture slope, so it is held to what keeps
            # the signature layer at ISS_KEEP of its plain amplitude
            lo, hi = 0.0, 1.0
            if fit_k(shape_chips(lay1 + lay2 + pay_dir * beta_full[bo])) >= ISS_KEEP * k_plain:
                lo = 1.0
            else:
                for _ in range(10):
                    mid = (lo + hi) / 2
                    if fit_k(shape_chips(lay1 + lay2 + pay_dir * (mid * beta_full)[bo])) >= ISS_KEEP * k_plain:
                        lo = mid
                    else:
                        hi = mid
            beta = lo * beta_full
            m = shape_chips(lay1 + lay2 + pay_dir * beta[bo])
            k = fit_k(m)
    A = _resize(amplitude_grid(T, guard, k), W, H)
    g1, g2 = np.ones((TH, TW)), 1 + beta / W_PAY

    d = A * _render(m, g, W, H)
    scale = 1.0
    est = 10 * np.log10(255.0 ** 2 / (float(np.mean(np.square(d, dtype=np.float64))) + 0.125))
    if est < psnr_floor:  # only when even a flat-only mark is too strong (a tiny image)
        scale = float(10 ** ((est - psnr_floor) / 20))
        d *= scale
    vh, cov = chip_means(Y + d, g)
    z = whiten(vh, cov)
    sig_ok = float(np.mean(fold(z, g, pub.pn) * pub.sign > 0))
    pay_ok = float(np.mean(bit_sums(z, g, sec) * coded > 0))
    rng = np.random.default_rng(seed)
    u = rng.random((H, W), dtype=np.float32)
    out = np.floor(rgb.astype(np.float32) + (d + u)[..., None])
    out = np.clip(out, 0, 255).astype(np.uint8)
    diff = out.astype(np.float32) - rgb
    real_psnr = float(10 * np.log10(255.0 ** 2 / max(float(np.mean(np.square(diff, dtype=np.float64))), 1e-12)))
    rep = EmbedReport(photo_id, round(real_psnr, 2), round(k, 3), round(scale, 3), round(sig_ok, 3), round(pay_ok, 3),
                      (round(float(g1.mean()), 2), round(float(g2.mean()), 2)))
    return out, rep


def embed(img: Image.Image, photo_id: str, key: bytes, **kw) -> tuple[Image.Image, EmbedReport]:
    out, rep = embed_array(np.asarray(img.convert("RGB")), photo_id, key, **kw)
    return Image.fromarray(out, "RGB"), rep


# ---------------------------------------------------------------- detection

# Signature statistic above which the public layer counts as present, by how many grids were tried:
# one (the grid as made), a few thousand (autocorrelation scales x phases x tile shifts), or a sweep.
Z_FAST, Z_SYNC, Z_SWEEP = 5.0, 6.5, 7.0
Z_FOUND = Z_SYNC
Z_SURE = 20.0  # a fast-path statistic this high ends the search
ML_MARGIN = 6.0  # known-ids decoding: the best codeword's lead over the rest, in their standard deviations
# The forensic search picks each grid by how well it matches one photograph's whole mark, so the proof read
# there leans towards that photograph by construction: its own statistic must clear a bar sized for its
# trials (about 10^9: scales x phases x block shifts x photographs) before the proof read counts.
Z_FORENSIC = 7.5


@dataclass
class Detection:
    found: bool  # the public signature layer is present
    sig_z: float  # its strength, in standard deviations of the null
    grid: Grid | None = None
    signature: np.ndarray | None = None  # (TH, TW) folded, despread values: the reveal
    how: str = ""  # fast | sync | sweep
    verified: bool = False  # the proof layer decoded under the key and its MAC checks out
    id_hash: int | None = None
    photo_id: str | None = None
    payload_how: str = ""  # viterbi | known-ids
    soft: np.ndarray | None = None  # the proof layer's soft coded bits
    image_size: tuple = ()


def detrend(Zt: np.ndarray) -> np.ndarray:
    """A fold less its row and column means. Long straight edges in a photograph (tree trunks, a
    horizon) whiten to lines of like-signed chips, and every one of them lands on the same fold column
    or row: in one site photograph, 95% of its fold's energy. The random pattern has next to no row or
    column means, so taking them out costs the mark almost nothing."""
    return Zt - Zt.mean(axis=-1, keepdims=True) - Zt.mean(axis=-2, keepdims=True) + Zt.mean(axis=(-2, -1), keepdims=True)


def sig_strength(z: np.ndarray, g: Grid, pub: Public) -> tuple[float, np.ndarray]:
    """The signature statistic: the (detrended) fold's correlation with the bitmap over the fold's own
    energy. For a photograph without the mark it is a standard normal whatever the picture holds, since
    the public pattern is random and independent of it. (Over the chips' energy instead, texture that
    lines up with the tile piles up in the fold and inflates it: one unmarked site photograph read z = 9.)
    Returns the statistic and the despread fold (the reveal)."""
    D = detrend(fold(z, g, pub.pn) * pub.pn)
    stat = float(np.sum(D * pub.template)) / np.sqrt(float(np.sum(D * D)) + 1e-9)
    return stat, D * pub.pn


def read_payload(soft: np.ndarray, key: bytes, known_ids=None):
    """(verified, id hash, photo id or None, how). Viterbi first; then, if the photograph's ids are
    known, maximum likelihood over their codewords, accepted only when one stands far above the rest."""
    nrm = soft / (np.sqrt(np.mean(soft ** 2)) + 1e-9)
    bits, _ = viterbi(nrm)
    word = 0
    for b in bits:
        word = (word << 1) | int(b)
    idh, m = word >> MAC_BITS, word & ((1 << MAC_BITS) - 1)
    ok = mac(key, idh) == m
    lut = {id_hash(i): i for i in (known_ids or [])}
    if ok:
        return True, idh, lut.get(idh), "viterbi"
    if known_ids:
        ids = list(known_ids)
        scores = np.array([float(np.sum(nrm * (1.0 - 2.0 * conv_encode(info_bits(key, i))))) for i in ids])
        k = int(np.argmax(scores))
        rest = np.delete(scores, k)
        if len(rest) >= 8 and (scores[k] - rest.mean()) / (rest.std() + 1e-9) > ML_MARGIN:
            return True, id_hash(ids[k]), ids[k], "known-ids"
    return False, None, None, ""


def _sub_means(Y: np.ndarray, g: Grid, sub: int):
    """Area means of Y on a grid of sub x sub cells per chip, and each cell's coverage by the image."""
    H, W = Y.shape
    gw, gh = g.gx * sub, g.gy * sub
    x0, y0 = g.ox, g.oy
    x1, y1 = g.ox + g.gx * g.s, g.oy + g.gy * g.sy
    pl, pt = max(0, int(np.ceil(-x0))), max(0, int(np.ceil(-y0)))
    pr, pb = max(0, int(np.ceil(x1 - W))), max(0, int(np.ceil(y1 - H)))
    Yp = np.pad(Y, ((pt, pb), (pl, pr)), mode="edge") if (pl or pt or pr or pb) else Y
    im = Image.fromarray(np.ascontiguousarray(Yp, np.float32), mode="F")
    box = (x0 + pl, y0 + pt, min(x1 + pl, Yp.shape[1]), min(y1 + pt, Yp.shape[0]))
    vals = np.asarray(im.resize((gw, gh), Image.Resampling.BOX, box=box), np.float32)
    xs = x0 + (np.arange(gw) + 0.5) * (x1 - x0) / gw
    ys = y0 + (np.arange(gh) + 0.5) * (y1 - y0) / gh
    cov = ((ys >= 0) & (ys < H)).astype(np.float32)[:, None] * ((xs >= 0) & (xs < W)).astype(np.float32)[None, :]
    return vals, cov


def chip_means(Y: np.ndarray, g: Grid) -> tuple[np.ndarray, np.ndarray]:
    vals, cov = _sub_means(Y, g, 4)
    return vals.reshape(g.gy, 4, g.gx, 4).mean(axis=(1, 3)), cov.reshape(g.gy, 4, g.gx, 4).mean(axis=(1, 3))


def _work(Y: np.ndarray, s_px: float, target: float = 4.0):
    """Shrink Y so a chip of s_px pixels becomes about `target` pixels; returns (Yw, factor)."""
    f = min(1.0, target / s_px)
    if f > 0.95:
        return Y, 1.0
    H, W = Y.shape
    w, h = max(8, round(W * f)), max(8, round(H * f))
    return _resize(Y, w, h, Image.Resampling.BOX), w / W


def _score_grid(Yw, g, pub):
    v, cov = chip_means(Yw, g)
    z = whiten(v, cov)
    return sig_strength(z, g, pub)[0], z


def _offset_search(Yw, s, sy, pub, phases=4):
    """For chip size (s, sy) in work pixels: the best sub-chip phase and tile shift, by an FFT fold."""
    H, W = Yw.shape
    gx, gy = int(np.ceil(W / s)) + 1, int(np.ceil(H / sy)) + 1
    T = np.fft.rfft2(pub.template)
    best = (-1e9, None)
    for py in range(phases):
        for px in range(phases):
            g = Grid(s=s, sy=sy, gx=gx, gy=gy, ox=-px * s / phases, oy=-py * sy / phases)
            v, cov = chip_means(Yw, g)
            z = whiten(v, cov)
            Zt = np.zeros((TH, TW))
            np.add.at(Zt, (np.arange(gy)[:, None] % TH, np.arange(gx)[None, :] % TW), z)
            Zt = detrend(Zt)  # (row and column means commute with the shift)
            # C[dy, dx] = sum_c Zt[c] * template[c + d]
            C = np.fft.irfft2(np.conj(np.fft.rfft2(Zt)) * T, s=(TH, TW))
            k = int(np.argmax(C))
            dy, dx = divmod(k, TW)
            sc = C[dy, dx] / np.sqrt(float(np.sum(Zt * Zt)) + 1e-9)  # over the fold's energy (sig_strength)
            if sc > best[0]:
                best = (sc, Grid(s=s, sy=sy, gx=gx, gy=gy, ox=g.ox, oy=g.oy, tx=dx, ty=dy))
    return best


def _acf_scales(Yw, s0, lo=0.85, hi=1.8):
    """Chip sizes (work pixels) suggested by the autocorrelation peaks at one tile period."""
    H, W = Yw.shape
    r = Yw - _box(Yw, 2)
    r = np.clip(r / (np.sqrt(np.maximum(_box(r * r, 4), 0)) + 0.5), -3, 3)
    r -= r.mean()
    F = np.fft.rfft2(r, s=(2 * H, 2 * W))
    acf = np.fft.irfft2(np.abs(F) ** 2, s=(2 * H, 2 * W))
    acf /= acf[0, 0] + 1e-9
    out = []
    for axis, n_t, size in ((1, TW, W), (0, TH, H)):
        a, b = int(lo * n_t * s0), int(min(hi * n_t * s0, 0.8 * size))
        if b <= a + 4:
            continue
        if axis == 1:
            prof = np.max(np.stack([acf[d % (2 * H), a:b] for d in range(-2, 3)]), axis=0)
        else:
            prof = np.max(np.stack([acf[a:b, d % (2 * W)] for d in range(-2, 3)]), axis=0)
        base = np.array([np.median(prof[max(0, i - 12):i + 13]) for i in range(len(prof))])
        resid = prof - base
        for _ in range(3):
            k = int(np.argmax(resid))
            if resid[k] <= 0:
                break
            off = 0.0
            if 0 < k < len(prof) - 1:
                y0, y1, y2 = prof[k - 1], prof[k], prof[k + 1]
                den = y0 - 2 * y1 + y2
                off = 0.5 * (y0 - y2) / den if den < 0 else 0.0
            out.append((float(resid[k]), (a + k + off) / n_t, axis))
            resid[max(0, k - 6):k + 7] = -1
    out.sort(reverse=True)
    return out


def _refine(Yw, g, pub, rounds=3):
    best, _ = _score_grid(Yw, g, pub)
    step_s, step_o = 0.002, 0.125
    for _ in range(rounds):
        improved = False
        for field_, delta in (("s", step_s), ("sy", step_s), ("ox", step_o), ("oy", step_o)):
            for sgn in (-1, 1):
                h = Grid(**{**g.__dict__})
                if field_ in ("s", "sy"):
                    setattr(h, field_, getattr(g, field_) * (1 + sgn * delta))
                else:
                    unit = g.s if field_ == "ox" else g.sy
                    setattr(h, field_, getattr(g, field_) + sgn * delta * unit)
                sc, _ = _score_grid(Yw, h, pub)
                if sc > best:
                    best, g, improved = sc, h, True
        if not improved:
            step_s, step_o = step_s / 2, step_o / 2
    return best, g


def _to_full(g: Grid, f: float) -> Grid:
    return Grid(s=g.s / f, sy=g.sy / f, gx=g.gx, gy=g.gy, ox=g.ox / f, oy=g.oy / f, tx=g.tx, ty=g.ty)


def _content_box(Y: np.ndarray, tol: float = 1.2):
    """The photograph inside a screenshot: trim edge rows and columns that are one flat colour."""
    H, W = Y.shape

    def run(lines, ref):
        n = 0
        for ln in lines:
            if float(ln.std()) < tol and abs(float(ln.mean()) - ref) < 3:
                n += 1
            else:
                break
        return n

    corner = float(np.median([Y[0, 0], Y[0, -1], Y[-1, 0], Y[-1, -1]]))
    t = run(Y, corner)
    b = run(Y[::-1], corner)
    l = run(Y.T, corner)
    r = run(Y.T[::-1], corner)
    if t + b >= H - 16 or l + r >= W - 16:
        return 0, 0, W, H
    return l, t, W - r, H - b


def candidates(Y: np.ndarray, pub: Public, sweep: bool = True, keep: int = 8):
    """Candidate chip grids for a luminance image, strongest first, as (statistic, grid, how):
    the grid as made (a rendition); the same inside a screenshot's flat border (trim); scales from
    the autocorrelation with an FFT fold for the offset (sync); a sweep of scales (sweep). Each
    statistic must clear threshold_for(how) for the public layer to count as found; with the key, a
    weaker candidate still counts when the proof layer read there verifies."""
    H, W = Y.shape
    out = []
    g0 = grid_for(W, H)
    sc, _ = _score_grid(Y, g0, pub)
    out.append((sc, g0, "fast"))
    if sc >= Z_SURE:
        return out
    x0, y0, x1, y1 = _content_box(Y)
    if (x0, y0, x1, y1) != (0, 0, W, H):
        gt = grid_for(x1 - x0, y1 - y0)
        st, _ = _score_grid(np.ascontiguousarray(Y[y0:y1, x0:x1]), gt, pub)
        gt.ox, gt.oy = float(x0), float(y0)
        out.append((st, gt, "trim"))
        if st >= Z_SURE:
            return sorted(out, key=lambda c: -c[0])
    Yw, f = _work(Y, g0.s)
    s0 = g0.s * f
    found = []
    tried = []
    for strength, sc_, axis in _acf_scales(Yw, s0)[:4]:
        if any(abs(sc_ / t - 1) < 0.004 for t in tried):
            continue
        tried.append(sc_)
        stat, g = _offset_search(Yw, sc_, sc_, pub)
        found.append((stat, g, "sync"))
    if sweep and max([c[0] for c in found] + [sc]) < Z_SYNC + 2:
        c = 0.96
        while c <= 1.75:
            stat, g = _offset_search(Yw, s0 * c, s0 * c, pub, phases=2)
            found.append((stat, g, "sweep"))
            c *= 1.004
    found.sort(key=lambda c: -c[0])
    kept = []
    for stat, g, how in found:
        if any(abs(g.s / k[1].s - 1) < 0.003 for k in kept):
            continue
        kept.append((stat, g, how))
        if len(kept) >= keep:
            break
    for stat, g, how in kept:
        st2, g2 = _refine(Yw, g, pub)
        out.append((st2, _to_full(g2, f), how) if st2 > stat else (stat, _to_full(g, f), how))
    return sorted(out, key=lambda c: -c[0])


def _forensic(Y: np.ndarray, pub: Public, sec: Secret, ids, keep: int = 6):
    """With the key and the list of the site's photographs: search scales and offsets for the whole
    mark (both layers) of each photograph at once, about 1.7 times the signature layer's statistic.
    Returns candidates as (statistic, grid, "forensic") for the payload to verify."""
    H, W = Y.shape
    g0 = grid_for(W, H)
    Yw, f = _work(Y, g0.s)
    s0 = g0.s * f
    BH, BW = 2 * TH, 2 * TW  # the 2x2-tile block over which the whole mark repeats
    tiles = []
    for i in ids:
        coded = 1.0 - 2.0 * conv_encode(info_bits(sec.key, i))
        t = W_SIG * np.tile(pub.template, (2, 2)) + W_PAY * sec.pn * coded[sec.bit_of]
        tiles.append(t / np.sqrt(np.mean(t * t)))
    TF = np.fft.rfft2(np.array(tiles), axes=(1, 2))
    found = []
    c = 0.96
    while c <= 1.75:
        sc = s0 * c
        gx, gy = int(np.ceil(Yw.shape[1] / sc)) + 1, int(np.ceil(Yw.shape[0] / sc)) + 1
        for py in range(2):
            for px in range(2):
                g = Grid(s=sc, sy=sc, gx=gx, gy=gy, ox=-px * sc / 2, oy=-py * sc / 2)
                v, cov = chip_means(Yw, g)
                z = whiten(v, cov)
                Zt = np.zeros((BH, BW))
                np.add.at(Zt, (np.arange(gy)[:, None] % BH, np.arange(gx)[None, :] % BW), z)
                Zt = detrend(Zt)
                C = np.fft.irfft2(np.conj(np.fft.rfft2(Zt))[None] * TF, s=(BH, BW), axes=(1, 2))
                k = int(np.argmax(C))
                which, rem = divmod(k, BH * BW)
                dy, dx = divmod(rem, BW)
                st = C[which, dy, dx] / np.sqrt(float(np.sum(Zt * Zt)) + 1e-9)
                found.append((st, Grid(s=sc, sy=sc, gx=gx, gy=gy, ox=g.ox, oy=g.oy, tx=dx, ty=dy)))
        c *= 1.004
    found.sort(key=lambda x: -x[0])
    kept = []
    for st, g in found:
        if any(abs(g.s / k[1].s - 1) < 0.003 for k in kept):
            continue
        kept.append((st, g))
        if len(kept) >= keep:
            break
    out = []
    for st, g in kept:
        st2, g2 = _refine(Yw, g, pub)
        out.append((st, _to_full(g2 if st2 > _score_grid(Yw, g, pub)[0] else g, f), "forensic"))
    return out


def locate(Y: np.ndarray, pub: Public, sweep: bool = True):
    """The strongest candidate grid: (statistic, grid, how)."""
    return candidates(Y, pub, sweep=sweep)[0]


def threshold_for(how: str) -> float:
    return {"fast": Z_FAST, "trim": Z_FAST + 0.5, "sync": Z_SYNC, "sweep": Z_SWEEP}.get(how, Z_SWEEP)


def detect(img, key: bytes | None = None, known_ids=None, sweep: bool = True, tries: int = 8) -> Detection:
    """Read a photograph: is the signature there, where is the grid, and (with the key) whose and which photo."""
    if isinstance(img, (str, Path)):
        img = load_srgb(img)
    rgb = np.asarray(img.convert("RGB")) if isinstance(img, Image.Image) else img
    Y = luma(rgb)
    pub = public_layer()
    cands = candidates(Y, pub, sweep=sweep)
    passing = [c for c in cands if c[0] >= threshold_for(c[2])]
    stat, g, how = passing[0] if passing else cands[0]
    det = Detection(found=bool(passing), sig_z=round(float(stat), 2), grid=g, how=how,
                    image_size=(rgb.shape[1], rgb.shape[0]))
    if key is not None:
        sec = secret_layer(key)
        # the grid as made and the trimmed one first (renditions and screenshots), then by strength
        first = [c for c in cands if c[2] in ("fast", "trim")]
        rest = [c for c in cands if c[2] not in ("fast", "trim")]
        order = first + rest[:tries]
        for st, g1, hw in order:
            v, cov = chip_means(Y, g1)
            z = whiten(v, cov)
            for gg in parities(g1):
                soft = bit_sums(z, gg, sec)
                ok, idh, pid, via = read_payload(soft, key, known_ids)
                if det.soft is None:
                    det.soft = soft
                if ok:
                    det.verified, det.id_hash, det.photo_id, det.payload_how = ok, idh, pid, via
                    det.soft, det.grid, det.how, det.sig_z = soft, gg, hw, round(float(st), 2)
                    det.found = True  # a verified payload is stronger evidence than any threshold
                    break
            if det.verified:
                break
        if not det.verified and known_ids and sweep:
            for st, g1, hw in _forensic(Y, pub, sec, list(known_ids)):
                if st < Z_FORENSIC:
                    continue
                v, cov = chip_means(Y, g1)
                z = whiten(v, cov)
                for gg in [g1] + [p for p in parities(g1) if (p.tx, p.ty) != (g1.tx, g1.ty)]:
                    soft = bit_sums(z, gg, sec)
                    ok, idh, pid, via = read_payload(soft, key, known_ids)
                    if ok:
                        det.verified, det.id_hash, det.photo_id, det.payload_how = ok, idh, pid, via
                        det.soft, det.grid, det.how = soft, gg, hw
                        det.sig_z = round(float(_score_grid(Y, gg, pub)[0]), 2)
                        det.found = True
                        break
                if det.verified:
                    break
    v, cov = chip_means(Y, det.grid)
    z = whiten(v, cov)
    det.signature = sig_strength(z, det.grid, pub)[1] / np.sqrt(np.maximum(_counts(z, det.grid), 1))
    return det


def _counts(z, g):
    jj, ii = tile_index(g)
    out = np.zeros((TH, TW))
    np.add.at(out, (jj, ii), (z != 0).astype(np.float64))
    return out
