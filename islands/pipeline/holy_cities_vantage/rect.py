import cv2, numpy as np, sys
img = cv2.imread('~/Pictures/Lightroom Exports/rome-first/DSC_6834_camera.jpg')
Hh, Ww = img.shape[:2]
vh = np.load('vh.npy'); vv = np.load('vv.npy'); Vx = vh / vh[2]; Vy = vv / vv[2]
f = float(sys.argv[1]) if len(sys.argv) > 1 else 7582.0
cx = Ww / 2
# cy from orthogonality of the two vanishing directions
a = Vx[0]-cx; b = Vy[0]-cx
# (a)(b) + (Vx1 - cy)(Vy1 - cy) + f^2 = 0  -> cy^2 - (Vx1+Vy1) cy + Vx1*Vy1 + a b + f^2 = 0
B = -(Vx[1]+Vy[1]); C = Vx[1]*Vy[1] + a*b + f*f
cy = (-B - np.sqrt(B*B - 4*C)) / 2 if False else None
r = np.roots([1, B, C]); cy = r[np.argmin(np.abs(r - Hh/2))].real
K = np.array([[f,0,cx],[0,f,cy],[0,0,1.0]]); Ki = np.linalg.inv(K)
ex = Ki @ Vx; ex /= np.linalg.norm(ex)
up = Ki @ Vy; up /= np.linalg.norm(up)
if up[1] > 0: up = -up
if ex[0] < 0: ex = -ex
n = np.cross(up, ex)  # check sign: should point forward
if n[2] < 0: n = -n
print('f', f, 'cx', cx, 'cy', round(cy,1), 'ex.up', round(float(ex@up),5))
pitch = np.degrees(np.arcsin(up[2])); 
print('pitch up deg', round(pitch,2), 'facade normal vs optical axis deg', round(np.degrees(np.arccos(n[2])),2))
# yaw: angle between the optical axis's horizontal part and the facade normal
z = np.array([0,0,1.0]); zh = z - (z@up)*up; zh /= np.linalg.norm(zh)
yaw = np.degrees(np.arctan2(zh@ex, zh@n)); print('yaw (optical axis right of the facade normal), deg', round(yaw,2))
# roll: image x axis vs horizontal
x = np.array([1.0,0,0]); print('roll: camera x vs horizontal plane, deg', round(np.degrees(np.arcsin(x@up)),3))
Hm = K @ np.c_[ex, up, n]   # (X, Y, 1) on the plane at unit distance -> image
Hi = np.linalg.inv(Hm)
corners = np.array([[0,0,1],[Ww,0,1],[0,Hh,1],[Ww,Hh,1]], float).T
P = Hi @ corners; P = P[:2]/P[2]
print('plane extents X', P[0].round(3), 'Y', P[1].round(3))
np.savez('cam.npz', K=K, ex=ex, up=up, n=n, Hm=Hm)
# rectified elevation: s px per unit D, X from Xmin..Xmax, Y up
X0, X1 = P[0].min(), P[0].max(); Y0, Y1 = P[1].min(), P[1].max()
s = 3000 / (X1 - X0)
Wout = int((X1-X0)*s); Hout = int((Y1-Y0)*s)
# out pixel (i,j) -> plane (X0 + i/s, Y1 - j/s)
A = np.array([[1/s, 0, X0],[0, -1/s, Y1],[0,0,1]])
M = Hm @ A
out = cv2.warpPerspective(img, M, (Wout, Hout), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_AREA)
cv2.imwrite('rect.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, 85])
np.save('rectA.npy', A); print('rect size', Wout, Hout, 'px per D', round(s,1), 'X0', round(X0,4), 'Y1', round(Y1,4))
