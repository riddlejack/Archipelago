# skyj.py NAME : the truth. All photos of a drive piece moved together until their skylines end where the laser's do; kept only where random halves agree
import sys,pickle,json,os,numpy as np
sys.path.insert(0,'/home/user/Archipelago')
from photocopy import passersby as P
from photocopy.raster import Grid
from concurrent.futures import ThreadPoolExecutor
n=sys.argv[1]
if not os.path.exists(n+'.laser.npz'): sys.exit()
r=pickle.load(open(n+'.pkl','rb'));L=np.load(n+'.laser.npz');h=float(L['half']);g=Grid(h,L['top'].shape[0]);A=P.Around(L['top'],L['ground'],g)
S=3;s=np.arange(-14,14.1,1.);GX,GZ=(q.ravel() for q in np.meshgrid(s,s));rng=np.random.default_rng(1)
def line(d):
    d={**d,'round':d['camera_type'] in('spherical','equirectangular')};d['R']=P._turn(d['computed_rotation'])
    if not d['round'] and not d.get('camera_parameters'): return None
    im=P._open(d)
    if im is None: return None
    l,ok=P.skyline(im,d);k=ok.reshape(-1,S).all(1);w=np.median(l.reshape(-1,S),1)
    return (d['x'],d['z'],k,w,l,ok) if k.sum()>=9 else None
def res(D):
    b=np.clip(np.median(D,1),-3,3)[:,None]; return np.minimum(np.abs(D-b),12).mean(1)+.15*np.abs(b[:,0])
def table(q):
    x,z,k,w=q[:4];e=A.edge(x+GX,z+GZ);ins=A.at(A.top,x+GX,z+GZ)-A.at(A.floor,x+GX,z+GZ)>2.5
    return np.stack([res(np.roll(e,-t,1)[:,k]-w[k]) for t in(-1,0,1)])+3*ins
def best(T): m=T.mean(0);t,i=np.unravel_index(m.argmin(),m.shape);return GX[i],GZ[i],t,m[t,i],m
out={}
C=[c for c in r['clouds'] if len(c['photos'])>=6 and np.hypot(*c['A'][:,:2].T).min()<r['half']]
for c in sorted(C,key=lambda c:-len(c['photos']))[:16]:
    k=c['photos'];k=[k[i] for i in np.unique(np.linspace(0,len(k)-1,min(len(k),20)).astype(int))]
    k=[i for i in k if max(abs(r['photos'][i]['x']),abs(r['photos'][i]['z']))<h-25]
    with ThreadPoolExecutor(8) as p: q=[v for v in p.map(lambda i:line(r['photos'][i]),k) if v]
    if len(q)<5: continue
    T=np.array([table(v) for v in q]);x,z,t,v,m=best(T);far=np.hypot(GX-x,GZ-z);sec=float(m[:,far>3].min())
    H=[]
    for _ in range(12):
        i=rng.permutation(len(T))[:len(T)//2];a=best(T[i]);H.append(np.hypot(a[0]-x,a[1]-z))
    fx=fz=ft=None
    if np.percentile(H,80)<=1.5 and sec-v>=.25: # the last half metre and the facing to a degree
        u=np.arange(-1.5,1.6,.5);ux,uz=(a.ravel() for a in np.meshgrid(u+x,u+z));tot=0;TT=range(-6,7)
        for a in q:
            e=A.edge(a[0]+ux,a[1]+uz,step=1);K=a[5];tot=tot+np.stack([res(np.roll(e,-t,1)[:,K]-a[4][K]) for t in TT])
        ti,i=np.unravel_index(tot.argmin(),tot.shape);fx,fz,ft=float(ux[i]),float(uz[i]),float(TT[ti])
    zero=int(np.argmin(np.hypot(GX,GZ)))
    out[c['id']]=dict(gold=fx is not None,fx=fx,fz=fz,fturn=ft,n=len(q),dx=float(x),dz=float(z),turn=(int(t)-1)*S,left=float(v),was=float(m[1,zero]),second=sec,halves=float(np.percentile(H,80)),x=[a[0] for a in q],z=[a[1] for a in q])
json.dump(out,open(n+'.truth2.json','w'));print(n,len(C),len(out),sum(o['gold'] for o in out.values()),flush=True)
