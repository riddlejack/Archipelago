"""draw.py MESH.bin OUT.jpg [VIEW ...]: a great building by sun and sky in seconds, without a page (embree). A VIEW is `bearing,pitch_up?,...`:
   NAME or yaw,dist,up,lens[,aim]  where yaw is the way one looks in degrees from north, dist metres from its middle (0: chosen so that it fills the picture),
   up the eye over the ground, lens the picture's height in degrees, aim what share of its height the middle of the picture lies at. Several views stand side by side."""
import sys, json, math
import numpy as np
from PIL import Image
from embreex import rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
f, out, views = sys.argv[1], sys.argv[2], sys.argv[3:] or ['front', 'corner']
b = open(f, 'rb').read(); n = int.from_bytes(b[:4], 'little'); h = json.loads(b[4:4 + n]); o = 4 + n
A = {}
for name, t, k in h['arrays']:
    o = (o + 3) // 4 * 4
    d = np.dtype(t); A[name] = np.frombuffer(b, d, k, o); o += k * d.itemsize
P = A['position'].reshape(-1, 3).astype(np.float32); I = A['index'].reshape(-1, 3).astype(np.int32); N = A['normal'].reshape(-1, 3).astype(np.float32) / 127; C = (A['colour'].reshape(-1, 3).astype(np.float32) / 255) ** 2; S = A['stuff']; Z = A['size'].astype(np.float32) / 50
lo, hi = P.min(0), P.max(0); mid = (lo + hi) / 2; top = hi[1]
R = 3000.
g0 = len(P); G = np.array([[-R, 0, -R], [R, 0, -R], [R, 0, R], [-R, 0, R]], np.float32)
P2 = np.vstack([P, G]); I2 = np.vstack([I, [[g0, g0 + 2, g0 + 1], [g0, g0 + 3, g0 + 2]]]).astype(np.int32)
for q in (h.get('round', []) if __import__('os').environ.get('HOOD') else []): # its neighbours, as gray blocks
    k = len(P2); r = np.array(q['p'], np.float32).reshape(-1, 2); m = len(r)
    P2 = np.vstack([P2, np.c_[r[:, 0], np.zeros(m), r[:, 1]], np.c_[r[:, 0], np.full(m, q['h']), r[:, 1]]]).astype(np.float32)
    s = [[k + i, k + (i + 1) % m, k + m + (i + 1) % m] for i in range(m)] + [[k + i, k + m + (i + 1) % m, k + m + i] for i in range(m)] + [[k + m, k + m + i, k + m + i + 1] for i in range(1, m - 1)]
    I2 = np.vstack([I2, s]).astype(np.int32)
scene = rs.EmbreeScene(); mesh = TriangleMesh(scene, P2[I2].astype(np.float32))
nt = len(I)
sun = np.array(h.get("sun", [-.55, .62, .56]), np.float32); front = math.radians(h.get('front', 0))  # `front` the bearing one looks along when facing the front
rng = np.random.default_rng(1)
noise = rng.random((256, 256)).astype(np.float32)
def val(u, v):
    i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, c = u - i, v - j; a, c = a * a * (3 - 2 * a), c * c * (3 - 2 * c)
    g = lambda p, q: noise[(p) & 255, (q) & 255]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - c) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * c
def shoot(o, d, far=1e6): return scene.run(o.astype(np.float32), d.astype(np.float32), query='INTERSECT', output=1, dists=np.full(len(o), far, np.float32))
def picture(v, W, H, aa=2):
    by = v[0] == 'd' and ',' in v  # d-35,40,1.7,60,.4 : the bearing against the front's own, the distance from its door
    if by: q = [float(k) for k in v[1:].split(',')]; q[0] += math.degrees(front)
    elif ',' in v: q = [float(k) for k in v.split(',')]
    else: q = {'front': [math.degrees(front), 0, 1.7, 0], 'corner': [math.degrees(front) - 38, 0, 1.7, 0], 'back': [math.degrees(front) + 150, 0, 1.7, 0], 'other': [math.degrees(front) + 40, 0, 1.7, 0], 'air': [math.degrees(front) - 35, 0, top * 2.2, 0], 'side': [math.degrees(front) - 90, 0, 1.7, 0], 'door': [math.degrees(front), 14, 1.7, 60, .12]}[v]
    yaw, dist, up, lens = q[:4]; aim = q[4] if len(q) > 4 else None; a = math.radians(yaw); fw = np.array([math.sin(a), 0, -math.cos(a)]); rt = np.array([math.cos(a), 0, math.sin(a)])
    rel = P - mid; w = np.abs(rel @ rt).max(); deep = -(rel @ fw).min(); c = mid.copy(); c[1] = 0
    if v in ('front', 'door', 'corner', 'other') and 'door' in h: c[[0, 2]] = h['door']; deep = 0 if v in ('front', 'door') else deep; w = max(np.abs((P - c)[:, [0, 2]] @ rt[[0, 2]]).max() if v == 'front' else w, 4)
    if by and 'door' in h: c[[0, 2]] = h['door']; deep = 0
    lens = lens or 58; th = math.tan(math.radians(lens) / 2)
    if not dist: dist = max(w / (th * W / H) * 1.06, top / (2 * th) * 1.15); 
    eye = c - fw * (dist + deep) + np.array([0, up, 0]); 
    # an upright picture, its lens risen
    if up > top: aimy = top * .35; sh = None
    else: aimy = (top * .5 if aim is None else top * aim); sh = (aimy - up) / (dist + (0 if v == 'front' else deep * .5))
    if sh is None: t = c + np.array([0, aimy, 0]) - eye; t /= np.linalg.norm(t); r = np.cross(t, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, t); sh = 0; fw = t; rt = r
    else: u = np.array([0, 1., 0]); sh = min(sh, th * 1.1)
    w2, h2 = W * aa, H * aa; x = ((np.arange(w2) + .5) / w2 * 2 - 1) * th * W / H; y = (1 - (np.arange(h2) + .5) / h2 * 2) * th + sh
    X, Y = np.meshgrid(x, y); D = (fw[None] + X.reshape(-1, 1) * rt[None] + Y.reshape(-1, 1) * u[None]).astype(np.float32); D /= np.linalg.norm(D, axis=1, keepdims=True); O = np.broadcast_to(eye.astype(np.float32), D.shape).copy()
    hit = shoot(O, D); tri = hit['primID']; sky = np.stack([.36 + .4 * (1 - np.clip(D[:, 1], 0, 1)) ** 3, .55 + .3 * (1 - np.clip(D[:, 1], 0, 1)) ** 3, .86 + .05 * (1 - np.clip(D[:, 1], 0, 1)) ** 3], 1); col = sky * 1.0
    k = np.where(tri >= 0)[0]; t = tri[k]; p = O[k] + D[k] * hit['tfar'][k, None]; own = t < nt
    nn = np.zeros((len(k), 3), np.float32); cc = np.full((len(k), 3), .24, np.float32); st = np.full(len(k), 1); sz = np.zeros(len(k), np.float32)
    f3 = I2[t]; e1, e2 = P2[f3[:, 1]] - P2[f3[:, 0]], P2[f3[:, 2]] - P2[f3[:, 0]]; gn = np.cross(e1, e2); gn /= np.linalg.norm(gn, axis=1, keepdims=True) + 1e-12
    fo = f3[own]; uu, vv = hit['u'][k][own, None], hit['v'][k][own, None]
    nn[own] = N[fo[:, 0]] * (1 - uu - vv) + N[fo[:, 1]] * uu + N[fo[:, 2]] * vv; cc[own] = C[fo[:, 0]] * (1 - uu - vv) + C[fo[:, 1]] * uu + C[fo[:, 2]] * vv; st[own] = S[fo[:, 0]]; sz[own] = Z[fo[:, 0]]
    nn[~own] = gn[~own]; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
    wrong = own & ((nn * D[k]).sum(1) > .15); nn = np.where(((nn * D[k]).sum(1) > 0)[:, None], -nn, nn); gs = np.where(((gn * D[k]).sum(1) > 0)[:, None], -gn, gn)
    # the grain of its stuffs, enough to judge by
    az = np.abs(nn[:, 1]) > .72; uv = np.where(az, p[:, 0], p[:, 0] * nn[:, 2] - p[:, 2] * nn[:, 0]); vy = np.where(az, p[:, 2], p[:, 1]); near = np.clip(1.6 - hit['tfar'][k] * th / H * 60, 0, 1)
    big = val(uv * .21 + 7, vy * .16) * .5 + val(uv * .9, vy * .13 + 3) * .5
    lay = np.isin(st, (0, 1, 10, 18, 9)) & own; row = np.where(sz < .06, np.where(st == 9, .075, 0), sz); on = lay & (row > .05) & (row < 5); r_ = np.where(on, row, 1); cr = np.floor(vy / r_); L_ = r_ * 1.9; st_ = np.floor(uv / L_ + .5 * (cr % 2)); lot = noise[(cr * 37 + st_ * 11).astype(int) & 255, (cr * 5 + st_ * 71).astype(int) & 255]
    seam = np.minimum(np.abs((vy / r_ + .5) % 1 - .5) * r_, np.abs((uv / L_ + .5 * (cr % 2) + .5) % 1 - .5) * L_)
    cc *= np.where(on, 1 + (lot - .5) * .24 * near, 1)[:, None] * np.where(on & (seam < .012 + hit['tfar'][k] * th / H * .5), 1 - .3 * near, 1)[:, None]; cc *= (1 + (big - .5) * .22 * own)[:, None]
    tl = own & (st == 12); cc *= np.where(tl, .75 + .35 * np.abs(np.sin(uv * 13)), 1)[:, None]; sl = own & (st == 4); cc *= np.where(sl, .85 + .3 * noise[np.floor(vy / .19).astype(int) & 255, np.floor(uv / .27).astype(int) & 255], 1)[:, None]
    P0 = p + gs * .01; lit = np.clip(nn @ sun / np.linalg.norm(sun), 0, 1) * (gs @ sun > 0); m = lit > 0; sh_ = np.zeros(len(k)); sh_[m] = shoot(P0[m], np.broadcast_to(sun / np.linalg.norm(sun), (m.sum(), 3)).copy(), 1e5)['primID'] < 0
    amb = 0
    for _ in range(4):
        r1, r2 = rng.random(len(k)), rng.random(len(k)); ph = r1 * 2 * math.pi; rr = np.sqrt(r2); tx = np.cross(nn, np.where(np.abs(nn[:, 1:2]) < .9, [[0, 1, 0]], [[1, 0, 0]])); tx /= np.linalg.norm(tx, axis=1, keepdims=True) + 1e-9; ty = np.cross(nn, tx); d = tx * (rr * np.cos(ph))[:, None] + ty * (rr * np.sin(ph))[:, None] + nn * np.sqrt(1 - r2)[:, None]
        ao = shoot(P0, d, 60.); op = ao['primID'] < 0; amb = amb + .25 * np.where(op[:, None], np.array([.30, .36, .46]) * (1 + .3 * d[:, 1:2]), np.array([.13, .115, .095]) * (1 - np.exp(-ao['tfar'] / 9))[:, None] + .012)
    gl = own & (st == 7); v_ = cc * ((lit * sh_)[:, None] * np.array([2.1, 1.93, 1.66]) + amb); fr = (1 - np.abs((nn * D[k]).sum(1))) ** 4; v_ = np.where(gl[:, None], v_ * .5 + (.05 + .5 * fr)[:, None] * np.array([.5, .62, .8]), v_)
    if h.get('check'): v_ = np.where(wrong[:, None], np.array([3, 0, 3.]), v_)
    col[k] = v_; hz = 1 - np.exp(-hit['tfar'][k] / 4200); col[k] = col[k] * (1 - hz[:, None]) + np.array([.62, .72, .84]) * hz[:, None]
    im = col.reshape(H, aa, W, aa, 3).mean((1, 3)); im = im * 1.0; im = im * (2.51 * im + .03) / (im * (2.43 * im + .59) + .14); return (np.clip(im, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)
if __name__ == '__main__':
    W, H = [int(k) for k in (h.get('px') or '900x640').split('x')]; ims = [picture(v, W, H) for v in views]; Image.fromarray(np.hstack(ims)).save(out, quality=88); print(out, len(I), 'triangles', [round(float(k), 1) for k in hi - lo])
