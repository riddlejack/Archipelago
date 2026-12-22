import cv2, numpy as np, sys
r = cv2.imread('rect.jpg'); A = np.load('rectA.npy'); s = 1/A[0,0]; X0 = A[0,2]; Y1 = A[1,2]
a, b = int(sys.argv[1]), int(sys.argv[2]); out = sys.argv[3]
crop = r[a:b].copy()
for k in range(0, 110):
    x = int(round((k*0.01 - X0) * s))
    if 0 <= x < crop.shape[1]:
        col = (0,0,255) if k % 5 == 0 else (0,200,255)
        cv2.line(crop, (x, 0), (x, crop.shape[0]), col, 3 if k % 5 == 0 else 1)
        if k % 5 == 0: cv2.putText(crop, f'{k/100:.2f}', (x+4, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0,0,255), 3)
# horizontal ticks every 0.01 D in Y
for k in range(-5, 60):
    y = int(round((Y1 - k*0.01) * s)) - a
    if 0 <= y < crop.shape[0]:
        cv2.line(crop, (0, y), (60, y), (255,0,0), 3 if k % 5 == 0 else 1)
        if k % 5 == 0: cv2.putText(crop, f'{k/100:.2f}', (64, y+12), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255,0,0), 3)
cv2.imwrite(out, cv2.resize(crop, (2000, int(2000*crop.shape[0]/crop.shape[1]))), [cv2.IMWRITE_JPEG_QUALITY, 80])
