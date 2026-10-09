import cv2, numpy as np, sys, json
img = cv2.imread('~/Pictures/Lightroom Exports/rome-first/DSC_6834_camera.jpg', cv2.IMREAD_GRAYSCALE)
H, W = img.shape
print('size', W, H)
lsd = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
segs = lsd.detect(img)[0].reshape(-1, 4)
L = np.hypot(segs[:,2]-segs[:,0], segs[:,3]-segs[:,1])
ang = np.degrees(np.arctan2(segs[:,3]-segs[:,1], segs[:,2]-segs[:,0])) % 180
ymid = (segs[:,1]+segs[:,3])/2
hor = (L > 80) & ((ang < 25) | (ang > 155)) & (ymid < 2600)
ver = (L > 150) & (np.abs(ang - 90) < 12) & (ymid < 2600)
def homline(s):
    p = np.array([s[0], s[1], 1.0]); q = np.array([s[2], s[3], 1.0]); l = np.cross(p, q); return l / np.linalg.norm(l[:2])
def ransac(S, iters=4000, tol_deg=0.4, rng=np.random.default_rng(1)):
    lines = np.array([homline(s) for s in S]); lens = np.hypot(S[:,2]-S[:,0], S[:,3]-S[:,1])
    mids = np.c_[(S[:,0]+S[:,2])/2, (S[:,1]+S[:,3])/2]
    dirs = np.c_[S[:,2]-S[:,0], S[:,3]-S[:,1]] / lens[:,None]
    best = None
    for _ in range(iters):
        i, j = rng.choice(len(S), 2, replace=False)
        v = np.cross(lines[i], lines[j])
        if abs(v[2]) < 1e-12: v = v / np.linalg.norm(v)
        # angle between segment direction and direction from midpoint to vp
        if abs(v[2]) > 1e-9:
            vp = v[:2] / v[2]; d = vp[None,:] - mids; d /= np.linalg.norm(d, axis=1)[:,None]
        else:
            d = np.tile(v[:2] / np.linalg.norm(v[:2]), (len(S),1))
        c = np.abs(np.sum(d*dirs, axis=1)); err = np.degrees(np.arccos(np.clip(c, -1, 1)))
        inl = err < tol_deg; score = lens[inl].sum()
        if best is None or score > best[0]: best = (score, inl)
    inl = best[1]
    # least squares: vp minimizing sum of (l . v)^2 weighted by length
    A = lines[inl] * lens[inl, None]
    _, _, Vt = np.linalg.svd(A); v = Vt[-1]
    return v, inl
vh, ih = ransac(segs[hor]); vv, iv = ransac(segs[ver])
print('horizontal segs', hor.sum(), 'inliers', ih.sum(), 'vp', vh / vh[2] if abs(vh[2])>1e-12 else vh)
print('vertical segs', ver.sum(), 'inliers', iv.sum(), 'vp', vv / vv[2] if abs(vv[2])>1e-12 else vv)
np.save('vh.npy', vh); np.save('vv.npy', vv)
# draw inliers
col = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
for s in segs[hor][ih]: cv2.line(col, (int(s[0]),int(s[1])), (int(s[2]),int(s[3])), (0,0,255), 5)
for s in segs[ver][iv]: cv2.line(col, (int(s[0]),int(s[1])), (int(s[2]),int(s[3])), (255,0,0), 5)
cv2.imwrite('inliers.jpg', cv2.resize(col, (2000, int(2000*H/W))), [cv2.IMWRITE_JPEG_QUALITY, 80])
