"""Which way was this photo taken? For a photo whose position is known to a few meters (the phone's GPS) and whose lens is in the file.

The sky's edge and the walls in the photo are compared with what stands around that spot: a laser survey where there is one, else the map's
buildings with their heights, on bare ground, with hills up to 40 km off. Every facing is tried. No street photo is needed.

    from lineup import Models, lineup
    m = Models(sky=..., tilt=..., depth=..., classes=...)      # paths, see README.md
    r = lineup(image, f, around, compass=123.0, models=m)

`image`   RGB array, upright, at most 1024 px on the long side
`f`       focal length divided by the long side of the photo: the file's 35 mm figure / 35.3
`around`  what stands there, on a square 800 m wide with cells of 1 m, north up, the photo in the middle:
          ground, mid (8 km, 20 m), far (80 km, 150 m), bld (json: outlines as geojson in meters east and south, height, floors),
          and if there is a laser survey ls (tops) and lg (ground). `gather` in README.md shows how the pipeline's sources fill it.
`compass` the facing in the file, degrees from north. Some phones write 0 or a negative number for "no compass"; those count as none.
returns   facing (degrees from north), pitch, roll, lead, left (degrees left over), sure (True or False), why

Tested on street photos with recorded cameras; numbers in README.md. It says how the camera points. It doesn't make the position better.
"""
import json, math
import numpy as np, cv2
import horizon as hz

NAZ = hz.NAZ
TILTS = (-3, -1.5, 0, 1.5, 3)                       # degrees around the tilt the model reads from the photo
WEIGHT = dict(walls=2.5, tree=.5, bare=.4, thing=.4, above=.7, away=.04)
MOST = 6.0                                          # a skyline miss counts at most this many degrees
LEAD, NEAR_COMPASS, LEFT = .15, 45., 3.5               # sure needs all three; fixed before the last test
KIND = np.full(151, 3)                              # ADE20K classes: 0 building, 1 tree, 2 land, 3 anything else
KIND[[0, 1, 25, 48, 84, 51, 61, 79, 106, 8, 14, 86, 100]] = 0
KIND[[4, 17, 72, 66]] = 1
KIND[[16, 13, 34, 29, 9, 68, 94, 46, 60, 21, 26, 128, 113]] = 2


class Models:
    def __init__(self, sky, tilt, depth, classes, threads=2):
        import onnxruntime as ort, torch
        from transformers import AutoImageProcessor, EomtForUniversalSegmentation
        o = ort.SessionOptions(); o.intra_op_num_threads = threads
        self.sky_, self.tilt_, self.depth_ = (ort.InferenceSession(p, o, providers=["CPUExecutionProvider"]) for p in (sky, tilt, depth))
        self.prep, self.seg, self.torch = AutoImageProcessor.from_pretrained(classes), EomtForUniversalSegmentation.from_pretrained(classes).eval(), torch

    def sky(self, im):
        x = (cv2.resize(im, (320, 320), interpolation=cv2.INTER_AREA).astype("f4") / 255 - [.485, .456, .406]) / [.229, .224, .225]
        y = self.sky_.run(None, {self.sky_.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype("f4")})[0].squeeze()
        return (y - y.min()) / (np.ptp(y) + 1e-9) > .5

    def tilt(self, im, f):
        """Roll and pitch in degrees, pitch up positive: GeoCalib's fields, solved with the lens known."""
        from scipy.optimize import least_squares
        H, W = im.shape[:2]; s = 320 / min(H, W); w, h = round(W * s / 32) * 32, round(H * s / 32) * 32
        x = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA).astype("f4").transpose(2, 0, 1)[None] / 255
        u, uc, la, lc = self.tilt_.run(["up_field", "up_confidence", "latitude_field", "latitude_confidence"], {"image": x})
        j, i = np.mgrid[0:h:4, 0:w:4]
        X, Y = ((i + .5 - w / 2) * (W / w) / (f * max(W, H))).ravel(), ((j + .5 - h / 2) * (H / h) / (f * max(W, H))).ravel()
        R = np.stack([X, Y, np.ones_like(X)], -1) / np.sqrt(1 + X * X + Y * Y)[:, None]
        g = lambda a: a[::4, ::4].ravel()
        ux, uy, uc, la, lc = g(u[0, 0]), g(u[0, 1]), np.sqrt(g(uc[0])), g(la[0, 0]), np.sqrt(g(lc[0]))

        def miss(p):
            q = up(*np.degrees(p)); a, b = q[0] - X * q[2], q[1] - Y * q[2]; m = np.hypot(a, b) + 1e-9
            return np.r_[uc * (a / m - ux), uc * (b / m - uy), lc * (np.arcsin(np.clip(R @ q, -1, 1)) - la)]
        s = min((least_squares(miss, [0, t], loss="soft_l1", f_scale=.05) for t in (-.3, .1, .5)), key=lambda s: s.cost)
        return tuple(float(v) for v in np.degrees(s.x))

    def depth(self, im, f):
        H, W = im.shape[:2]; s = math.sqrt(616 * 812 / (W * H)); w, h = (max(14, round(x * s / 28) * 28) for x in (W, H))
        x = cv2.resize(im, (w, h), interpolation=cv2.INTER_CUBIC).astype("f4").transpose(2, 0, 1)[None]
        return self.depth_.run(["predicted_depth"], {"pixel_values": x})[0][0] * (f * max(w, h) / 1000.)

    def classes(self, im):
        from PIL import Image
        with self.torch.inference_mode():
            y = self.seg(**self.prep(images=Image.fromarray(im), return_tensors="pt"))
        return self.prep.post_process_semantic_segmentation(y, target_sizes=[(im.shape[0] // 2, im.shape[1] // 2)])[0].numpy()


def up(roll, pitch):
    r, t = math.radians(roll), math.radians(pitch)
    return np.array([math.sin(r) * math.cos(t), -math.cos(r) * math.cos(t), math.sin(t)])


def frame(g):
    f = np.array([0, 0, 1.]) - g[2] * g; f /= np.linalg.norm(f)
    return f, np.cross(f, g)


def skyline(sky, classes, W, H, F, n=90):
    """For n columns: where the sky ends (x, y over the focal length), 1 = an edge, 2 = no sky at the top, 0 = sky all the way; and what stands there."""
    h, w = classes.shape; x = (np.arange(n) + .5) / n; X, Y, T, K = (x - .5) * W / F, np.zeros(n), np.zeros(n, int), np.full(n, 3)
    if (classes == 2).mean() < .003:
        T[:], Y[:] = 2, -.5 * H / F
    else:
        for i in range(n):
            k = sky[:, int(x[i] * 320)]
            if not k[:4].any():
                T[i], Y[i] = 2, -.5 * H / F; continue
            e = np.flatnonzero(np.convolve(~k, np.ones(4), "valid") >= 4)   # four rows without sky: a wire doesn't end it
            if len(e):
                T[i], Y[i] = 1, (e[0] / 320 - .5) * H / F
    for i in range(n):
        j, r = int(x[i] * w), int(np.clip((Y[i] * F / H + .5) * h, 0, h - 1))
        a = classes[r + 2:r + 10, max(0, j - 2):j + 3] if T[i] == 1 else classes[0:6, max(0, j - 2):j + 3]
        a = a[a != 2]
        if a.size:
            K[i] = np.bincount(KIND[a]).argmax()
    return X, Y, T, K


def walls(z, classes, g, W, H, F, n=72):
    """How far the walls are, in n directions across the photo; NaN where there is none."""
    h, w = z.shape; s = cv2.resize(classes.astype("u1"), (w, h), interpolation=cv2.INTER_NEAREST)
    x, y = np.meshgrid(((np.arange(w) + .5) / w - .5) * W / F, ((np.arange(h) + .5) / h - .5) * H / F)
    p = np.stack([x * z, y * z, z], -1); fw, rt = frame(g); u, a, b = p @ g, p @ rt, p @ fw; r, az = np.hypot(a, b), np.degrees(np.arctan2(a, b))
    ok = (KIND[s] == 0) & (u > .2) & (u < 9) & (r > 1.5); e = np.linspace(az.min(), az.max(), n + 1); i = np.digitize(az[ok], e) - 1; v = r[ok]
    return (e[1:] + e[:-1]) / 2, np.array([np.median(v[i == k]) if (i == k).sum() >= 8 else np.nan for k in range(n)])


def raycast(polys, P, R=120.):
    """How far the nearest wall on the map is, in every direction from each place."""
    S = [s for p, _ in polys for s in zip(p[:-1], p[1:])]; out = np.full((len(P), NAZ), R, "f4")
    if not S:
        return None
    S = np.array(S); D = np.c_[hz.SA, hz.CA]
    for i, p in enumerate(P):
        a, b = S[:, 0] - p, S[:, 1] - p; e = b - a
        k = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / np.maximum(np.hypot(*e.T), 1e-6) < R; a, e = a[k], e[k]
        if not len(a):
            continue
        for s in range(0, NAZ, 90):
            d = D[s:s + 90]; den = d[:, None, 0] * e[None, :, 1] - d[:, None, 1] * e[None, :, 0]; den = np.where(np.abs(den) < 1e-9, 1e-9, den)
            t = (a[None, :, 0] * e[None, :, 1] - a[None, :, 1] * e[None, :, 0]) / den; u = (a[None, :, 0] * d[:, None, 1] - a[None, :, 1] * d[:, None, 0]) / den
            out[i, s:s + 90] = np.minimum(np.where((t > .3) & (u >= 0) & (u <= 1), t, R).min(1), R)
    return out


def lineup(im, f, around, compass=None, models=None, reach=10, step=2.5):
    H, W = im.shape[:2]; F = f * max(W, H); roll, pitch = models.tilt(im, f); cl = models.classes(im); X, Y, T, K = skyline(models.sky(im), cl, W, H, F)
    a = np.arange(-reach, reach + .1, step); P = np.stack(np.meshgrid(a, a), -1).reshape(-1, 2); P = P[np.hypot(*P.T) <= reach * 1.05]
    z = around; top, _, _ = hz.bldtop(z); ground = z["ground"]; see = {}
    if "ls" in z:
        t, g = (np.where(np.isfinite(z[k]), z[k], ground) for k in ("ls", "lg")); see["laser"] = hz.horizon(z, t, g, P)[0]
    see["map"] = hz.horizon(z, top, ground, P)[0]
    inside = hz.near(top, 400, *P.T) - hz.near(ground, 400, *P.T) > 2.5
    yaw = np.arange(0, NAZ, 2); C = np.zeros((len(TILTS), len(P), len(yaw)), "f4"); laser = "laser" in see; told = False
    k = (T == 1) | ((T == 2) & ((K == 0) | ((K == 1) & laser)))
    w = np.select([K == 0, K == 1, K == 2], [1., WEIGHT["tree"] if laser else WEIGHT["bare"], 1.], WEIGHT["thing"])
    if ((T == 1) & ((K == 0) | (K == 2) | ((K == 1) & laser))).sum() >= 12:
        told = True; d = np.c_[X, Y, np.ones(len(X))][k]; d /= np.linalg.norm(d, axis=1, keepdims=True); t, kk, w = T[k], K[k], w[k]
        for i, dp in enumerate(TILTS):
            g = up(roll, pitch + dp); fw, rt = frame(g); el = np.degrees(np.arcsin(np.clip(d @ g, -1, 1))).astype("f4")
            J = (np.round(np.degrees(np.arctan2(d @ rt, d @ fw)) * NAZ / 360).astype(int)[None] + yaw[:, None]) % NAZ; r = None
            for m, h in see.items():
                e = h[:, J] - el; off, low, high = np.minimum(np.abs(e), MOST), np.clip(-e, 0, MOST), np.clip(e, 0, MOST)
                v = np.where(t == 2, low * WEIGHT["above"], np.where((kk == 3) | ((kk == 1) & (m == "map")), high, off))  # (what the map lacks may only hide it)
                r = v if r is None else np.minimum(r, np.where(kk == 1, 9e9, v))
            C[i] += (r * w).sum(2) / w.sum()
    R = raycast(hz.polys(z), P)
    if R is not None:
        az, far = walls(models.depth(im, f), cl, up(roll, pitch), W, H, F); m = np.isfinite(far)
        if m.sum() >= 16:
            told = True; J = (np.round(az[m] * NAZ / 360).astype(int)[None] + yaw[:, None]) % NAZ
            C += WEIGHT["walls"] * min(1, m.sum() / 40) * np.min([np.minimum(np.abs(np.log(np.clip(far[m] * s, 1, 120) / R[:, J])), 1).mean(2) + .1 * abs(math.log(s)) for s in (.8, .9, 1, 1.12, 1.25)], 0)[None]
    if not told:
        return dict(sure=False, why="nothing in the photo that the map or a survey has", roll=roll, pitch=pitch)
    C += WEIGHT["away"] * np.hypot(*P.T)[None, :, None] + 2 * inside[None, :, None] + .05 * np.abs(TILTS)[:, None, None]
    c, deg = C.min((0, 1)), yaw * 360 / NAZ; i = int(c.argmin()); gap = lambda a, b: np.abs((a - b + 180) % 360 - 180)
    lead, left, facing = float(c[gap(deg, deg[i]) > 12].min() - c[i]), float(c[i]), float(deg[i]); a, _ = np.unravel_index(C[:, :, i].argmin(), C.shape[:2])
    known = compass is not None and compass > 0; agrees = known and gap(facing, compass) <= NEAR_COMPASS
    sure = left <= LEFT and lead >= LEAD and agrees
    why = ("agrees with the compass" if sure else "leftover too big" if left > LEFT else "another facing fits nearly as well" if lead < LEAD
           else "the compass says otherwise" if known else "no compass to check it")
    return dict(sure=bool(sure), why=why, facing=facing, pitch=pitch + TILTS[a], roll=roll, lead=lead, left=left, laser=laser)
