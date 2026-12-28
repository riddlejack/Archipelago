import sys;sys.argv=['x'];
import types
from m3d import *
torch.set_num_threads(1)
F_=glob.glob(C+'*.npz');lo=np.array([np.load(f)['v'][:,:2].min(0) for f in F_]).min(0)+25;hi=np.array([np.load(f)['v'][:,:2].max(0) for f in F_]).max(0)-25
S=[]
for x0 in np.arange(lo[0],hi[0],150):
    for y0 in np.arange(lo[1],hi[1],150):
        try:M=Model(np.array([x0+75,y0+75]),90)
        except ValueError:continue
        for x in np.arange(x0,min(x0+150,hi[0]),12):
            for y in np.arange(y0,min(y0+150,hi[1]),12):
                ok,k,u,v,t=M.cast(np.array([[x,y,300.]]),np.array([[0,0,-1.]]))
                if not ok[0]:continue
                g=M.ground((x,y))[0]
                if 300-t[0]-g<1.2:S.append((x,y,g+1.6))
np.save('grid.npy',np.array(S));print(len(S),lo,hi)
