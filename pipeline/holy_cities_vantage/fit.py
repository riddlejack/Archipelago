import numpy as np, sys
sys.path.insert(0,__import__('os').path.dirname(__import__('os').path.abspath(__file__)))
from cam_model import *
from scipy.optimize import least_squares
# column silhouette midpoints (row, x) and astragal rows; w is basilica south (left in the photo = +)
cols={5.41:[(1100,792.5),(1600,771.5)], -5.41:[(1100,1821.5),(1600,1820.5)], 'c12':[(1100,2480),(1600,2480.5)], 'c16':[(1100,2768),(1600,2765)]}
astr={5.41:248, -5.41:405, 'c12':485}
sag=[(4000,2768)]
def wof(k,p): return {'c12':p[7],'c16':p[8]}.get(k,k)
def uof(k,p): w=wof(k,p); return colU(abs(w))
def res(p):
  C=p[0:3]; yaw,pitch,roll,cy=p[3:7]; r=[]
  for k,ms in cols.items():
    w=wof(k,p); u=uof(k,p); a=project(bas2world(u,5,w),C,yaw,pitch,roll,cy)[0]; b=project(bas2world(u,25,w),C,yaw,pitch,roll,cy)[0]
    for (row,x) in ms: r.append(x-(a[0]+(b[0]-a[0])*(row-a[1])/(b[1]-a[1])))
  for k,row in astr.items():
    w=wof(k,p); q=project(bas2world(uof(k,p),24.23,w),C,yaw,pitch,roll,cy)[0]; r.append((row-q[1])*(0.5 if k=='c12' else 1))
  for (x,row) in sag:
    a=project(site2world(-138.6,7.17,-30),C,yaw,pitch,roll,cy)[0]; b=project(site2world(-138.6,7.17,30),C,yaw,pitch,roll,cy)[0]
    r.append(row-(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])))
  return np.array(r)
p0=np.array([-17,5.0,40.2,24,12.5,1.0,1331,-12.39,-16.86])
s=least_squares(res,p0,x_scale=[5,1,5,2,1,1,50,0.5,0.5])
p=s.x; print('rms px',np.sqrt(np.mean(s.fun**2)).round(2),'res',s.fun.round(1))
C=p[:3]; a,y,so=C[2]-150,C[1],-C[0]
print('C world',C.round(2),'site along',round(a,2),'south',round(so,2),'yaw pitch roll',p[3:6].round(3),'cy',round(p[6],1),'w12,w16',p[7:9].round(2))
np.save('p1.npy',p)
# cy held at the vanishing points' 1331
def res2(q): return res(np.r_[q[:6],1331,q[6:]])
s=least_squares(res2,np.r_[p0[:6],p0[7:]],x_scale=[5,1,5,2,1,1,0.5,0.5]); q=np.r_[s.x[:6],1331,s.x[6:]]
print('cy fixed: rms',np.sqrt(np.mean(s.fun**2)).round(2),'res',s.fun.round(1)); C=q[:3]
print('C',C.round(2),'along',round(C[2]-150,2),'south',round(-C[0],2),'ypr',q[3:6].round(3),'w12,w16',q[7:9].round(2))
np.save('p2.npy',q)
