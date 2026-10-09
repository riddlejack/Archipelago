import numpy as np, sys
c = np.load('cam.npz'); K, ex, up, n = c['K'], c['ex'], c['up'], c['n']
D = float(sys.argv[1]); xoff = float(sys.argv[2]); eye = float(sys.argv[3]); zc = float(sys.argv[4]) if len(sys.argv) > 4 else -35.41
B = np.c_[ex, up, n]; Ew = np.c_[[1,0,0],[0,1,0],[0,0,-1]]; M = Ew @ B.T
f = K[0,0]; cx, cy = K[0,2], K[1,2]; Hh = 3128
d = np.linalg.inv(K) @ np.array([cx, Hh/2, 1]); d /= np.linalg.norm(d)
dw = M @ d
pos = np.array([xoff, eye, zc + D])
tgt = pos + dw * 100
xw = M @ np.array([1.0, 0, 0]); roll = np.degrees(np.arcsin(xw[1]))
fov = 2*np.degrees(np.arctan(Hh/2/f))
print('pos', pos.round(2), 'target', tgt.round(2), 'roll(cam x up-tilt deg)', round(roll,3), 'vfov', round(fov,3))
print(f'cam:{pos[0]:.2f},{pos[1]:.2f},{pos[2]:.2f},{tgt[0]:.2f},{tgt[1]:.2f},{tgt[2]:.2f},{fov:.3f}')
