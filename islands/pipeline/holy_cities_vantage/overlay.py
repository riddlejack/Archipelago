import cv2, numpy as np, sys
r = cv2.imread(sys.argv[1]); out = sys.argv[2]
p = cv2.imread('~/Pictures/Lightroom Exports/rome-first/DSC_6834_camera.jpg')
W = 2000; Hh = int(round(W * r.shape[0] / r.shape[1]))
r = cv2.resize(r, (W, Hh), interpolation=cv2.INTER_AREA)
# the photo scaled to the same width, cropped/padded to the same height about its centre
ph = cv2.resize(p, (W, int(round(W * p.shape[0] / p.shape[1]))), interpolation=cv2.INTER_AREA)
if ph.shape[0] >= Hh:
    o = (ph.shape[0] - Hh)//2; ph = ph[o:o+Hh]
else:
    pad = Hh - ph.shape[0]; ph = cv2.copyMakeBorder(ph, pad//2, pad - pad//2, 0, 0, cv2.BORDER_CONSTANT)
e = cv2.Canny(cv2.cvtColor(ph, cv2.COLOR_BGR2GRAY), 60, 160)
g = cv2.cvtColor(cv2.cvtColor(r, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
g = (g * 0.75).astype(np.uint8); g[e > 0] = (0, 0, 255)
er = cv2.Canny(cv2.cvtColor(r, cv2.COLOR_BGR2GRAY), 60, 160)
g[er > 0] = np.maximum(g[er > 0], np.array([255, 160, 0], np.uint8))
cv2.imwrite(out, g, [cv2.IMWRITE_JPEG_QUALITY, 82])
sbs = np.vstack([r, ph]); cv2.imwrite(out.replace('.jpg', '-pair.jpg'), cv2.resize(sbs, (1400, int(1400*sbs.shape[0]/sbs.shape[1]))), [cv2.IMWRITE_JPEG_QUALITY, 80])
