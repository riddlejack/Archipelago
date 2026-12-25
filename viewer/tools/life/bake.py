"""Bake a modelled animal into viewer/public/life/NAME.bin: its skin, how open to the sky each point is, how far it goes with its leg,
and what is painted where. life-near.ts reads it, dresses it and grows its hair.

    python viewer/tools/life/bake.py horse|sheep [size of a cell .0038] [triangles]

Wants numpy, scipy, scikit-image and fast-simplification; about a minute and a half and 2 GB. Also leaves NAME.jpg in the working folder, to look at."""
import sys,json,gzip,time,numpy as np
from pathlib import Path
from sdf import *
name=sys.argv[1]; h=float(sys.argv[2]) if len(sys.argv)>2 else .0038; want=int(sys.argv[3]) if len(sys.argv)>3 else dict(horse=22000,sheep=16000)[name]
M=__import__(name); t0=time.time()
def half(f,lo,hi,h,chunk=40):
    from skimage.measure import marching_cubes
    lo=np.array(lo,float);hi=np.array(hi,float);lo[2]=0;n=np.ceil((hi-lo)/h).astype(int)+1; xs=[(lo[i]+np.arange(n[i])*h).astype(F) for i in range(3)]; V=np.empty(n,F)
    for i in range(0,n[0],chunk): V[i:i+chunk]=f(np.stack(np.meshgrid(xs[0][i:i+chunk],xs[1],xs[2],indexing='ij'),-1))
    v,t,_,_=marching_cubes(V,0.,spacing=(h,h,h)); v=v+lo; t=t[:,::-1]; mid=v[:,2]<h*1e-3; v[mid,2]=0
    m=np.arange(len(v)); new=np.cumsum(~mid)-1+len(v); m=np.where(mid,m,new); return np.vstack([v,v[~mid]*[1,1,-1]]),np.vstack([t,m[t][:,::-1]])
box=dict(horse=((-.66,-.012,0),(1.13,1.42,.27)),sheep=((-.80,-.012,0),(1.02,1.34,.37)))[name]
v,t=half(M.body,*box,h); print(len(v),len(t),time.time()-t0,flush=True)
# only what hangs together: no crumbs
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
_,lab=connected_components(coo_matrix((np.ones(len(t)*2),(np.r_[t[:,0],t[:,1]],np.r_[t[:,1],t[:,2]])),(len(v),len(v)))); big=np.bincount(lab); keep=np.argsort(big)[::-1]; print('pieces',big[keep][:6]); ok=big[lab]>len(v)*.004
t=t[ok[t[:,0]]]
import fast_simplification as fs
p,q=fs.simplify(v.astype(F),t.astype(np.int32),target_count=want,agg=3); used=np.unique(q); r=np.zeros(len(p),int); r[used]=np.arange(len(used)); p=p[used]; q=r[q]
# which way a point faces: from the shape itself, unless it has been drawn off it
fn=np.cross(p[q[:,1]]-p[q[:,0]],p[q[:,2]]-p[q[:,0]]); g=np.zeros_like(p)
for i in range(3): np.add.at(g,q[:,i],fn)
g/=np.maximum(np.linalg.norm(g,axis=1,keepdims=True),1e-12)
if (g*grad(M.body,p,.002)).sum(1).mean()<0: q=q[:,::-1]; g=-g
n=grad(M.body,p,.002); bad=((n*g).sum(1)<.35)&(np.linalg.norm(g,axis=1)>.5); n[bad]=g[bad]; lost=np.linalg.norm(n,axis=1)<.5; n[lost]=grad(M.body,p[lost],.01); lost=np.linalg.norm(n,axis=1)<.5; n[lost]=(0,1,0); print(len(p),len(q),'bad',bad.sum())
occ=np.ones(len(p))
for d,k in((.02,.30),(.06,.38),(.14,.32)): occ-=k*np.clip(1-M.body((p+n*d).astype(F))/d,0,1.4)
occ=np.clip(occ,.12,1)
W,paint=M.bind(p.astype(F),n)
lo=p.min(0);hi=p.max(0); P=np.round((p-lo)/(hi-lo)*65535).astype('<u2'); N=np.round(n*127).astype('i1'); C=np.round(np.clip(np.stack([occ,W]+paint,1),0,1)*255).astype('u1')
head=json.dumps(dict(n=len(p),t=len(q),lo=lo.round(6).tolist(),hi=hi.round(6).tolist(),ch=C.shape[1],**M.INFO)).encode(); head+=b' '*(-len(head)%4)
idx=q.astype('<u2'); raw=len(head).to_bytes(4,'little')+head+P.T.tobytes()+idx.tobytes()+N.T.tobytes()+C.T.tobytes(); out=gzip.compress(raw,9,mtime=0); (Path(__file__).resolve().parents[2]/'public'/'life'/f'{name}.bin').write_bytes(out); print(len(raw),len(out),time.time()-t0)
if __name__=='__main__':
    from PIL import Image
    col=M.show(paint,p); k=np.clip(occ,0,1)[:,None]
    a=look(p,q,n,col*k,(0,0),mid=(.18,.66,0),W=1000,H=760,span=1.95); b=look(p,q,n,np.stack([W,paint[0],paint[1]],1)*.7+.05,(30,8),mid=(.18,.66,0),W=800,H=760,span=1.6); c=look(p,q,n,col*k,(48,4),mid=(M.PX+.06,M.PY-.06,0),W=900,H=700,span=.6); e=look(p,q,n,col*k,(0,0),mid=(M.PX+.06,M.PY-.06,0),W=900,H=700,span=.6)
    Image.fromarray(np.vstack([np.hstack([a,b]),np.hstack([c,e])])).save(f'{name}.jpg',quality=92)
