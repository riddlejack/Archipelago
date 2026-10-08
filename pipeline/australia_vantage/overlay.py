"""overlay.py CAMJSON OUT [scale]: ray-cast the DEM from the camera, draw its silhouette and crease edges over the photograph,
and keep the hit points (east, north, height per pixel) in OUT.npz for picking control points."""
import sys, os, json, math
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cam import *
a = load_dem(os.environ.get('GRID', 'vcdem'))

def edges(cam, scale):
    t, hh, he, hn = raycast(cam, a, scale)
    tt = np.where(np.isfinite(t), t, 1e5)
    land = np.isfinite(hh) & (hh > 1.0)
    lt = np.log(tt)
    # depth discontinuity: the nearer pixel of a jump is the silhouette
    sil = np.zeros_like(land)
    jump = 0.06
    d = lt[:, 1:] - lt[:, :-1]
    sil[:, :-1] |= (d > jump) & land[:, :-1]
    sil[:, 1:] |= (d < -jump) & land[:, 1:]
    d = lt[1:, :] - lt[:-1, :]
    sil[:-1, :] |= (d > jump) & land[:-1, :]
    sil[1:, :] |= (d < -jump) & land[1:, :]
    # waterline / land-sea boundary
    wl = np.zeros_like(land)
    wl[:, 1:] |= land[:, 1:] != land[:, :-1]
    wl[1:, :] |= land[1:, :] != land[:-1, :]
    wl &= np.isfinite(t)
    # height contours on land every 10 m (structure of the cliff faces)
    q = np.floor(np.nan_to_num(hh) / 10)
    ct = np.zeros_like(land)
    ct[:, 1:] |= q[:, 1:] != q[:, :-1]
    ct[1:, :] |= q[1:, :] != q[:-1, :]
    ct &= land & ~sil
    return t, hh, he, hn, sil, wl, ct

if __name__ == "__main__":
    cam = json.load(open(sys.argv[1]))
    if isinstance(cam, dict): cam = cam["cam"]
    if len(cam) == 7: cam = list(cam) + [1396.4, 1053.4]
    out = sys.argv[2]; scale = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
    t, hh, he, hn, sil, wl, ct = edges(cam, scale)
    ph = Image.open(os.path.join(HERE, "photo3200.png")).convert("RGB").resize((t.shape[1], t.shape[0]), Image.LANCZOS)
    p = np.asarray(ph).copy()
    p[ct] = (0.5 * p[ct] + 0.5 * np.array([0, 255, 255])).astype(np.uint8)
    p[wl] = [255, 0, 255]
    p[sil] = [255, 0, 0]
    # sea horizon
    im = Image.fromarray(p); d = ImageDraw.Draw(im)
    pts = [(u * scale, horizon_v(cam, u) * scale) for u in np.linspace(0, 3200, 17)]
    d.line(pts, fill=(255, 255, 0), width=1)
    im.save(os.path.join(HERE, out))
    np.savez_compressed(os.path.join(HERE, out.rsplit(".", 1)[0] + ".npz"), t=t, h=hh, e=he, n=hn, scale=scale, cam=np.array(cam))
