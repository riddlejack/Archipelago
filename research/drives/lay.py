# lay a drive's wall points on the map's outlines
import json,pickle,sys,math,numpy as np
from scipy.ndimage import distance_transform_edt,map_coordinates
import cv2
CELL=.25
class Map:
    def __init__(s,name,half):
        s.R=half+70;n=int(2*s.R/CELL);s.n=n;E=np.zeros((n,n),np.uint8);I=np.zeros((n,n),np.uint8)
        for b in json.load(open(name+'.map.json')):
            q=[np.round((np.array(r).reshape(-1,2)+s.R)/CELL*16).astype(np.int32) for r in b['p']]
            cv2.fillPoly(I,q,1,shift=4);s_=[cv2.polylines(E,[r],True,1,1,shift=4) for r in q]
        s.inside=I;s.E=E
        # (a wall two houses share can't be seen)
        k=cv2.morphologyEx(I,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8));out=cv2.dilate(1-k,np.ones((5,5),np.uint8));E2=E&out
        s.d=distance_transform_edt(1-E2).astype(np.float32)*CELL;s.deep=distance_transform_edt(I).astype(np.float32)*CELL
    def at(s,a,x,z):
        i=((z+s.R)/CELL).astype(int).clip(0,s.n-1);j=((x+s.R)/CELL).astype(int).clip(0,s.n-1);return a[i,j]
def walls(c,half):
    """Places where points stand over each other: x, z and a weight."""
    X=c['X'];g=np.median(c['A'][:,2]);ca=c['A']
    near=np.min(np.hypot(X[:,None,0]-ca[None,::max(1,len(ca)//40),0],X[:,None,1]-ca[None,::max(1,len(ca)//40),1]),1)
    k=(X[:,2]>g+.3)&(X[:,2]<g+25)&(near<35)&(np.abs(X[:,:2]).max(1)<half+40);X=X[k]
    q=np.floor(X[:,:2]/.5).astype(int);u,i,m=np.unique(q,axis=0,return_inverse=True,return_counts=True);i=i.ravel()
    lo=np.full(len(u),1e9);hi=np.full(len(u),-1e9);np.minimum.at(lo,i,X[:,2]);np.maximum.at(hi,i,X[:,2])
    mx=np.zeros((len(u),2));np.add.at(mx,i,X[:,:2]);mx/=m[:,None]
    ok=(m>=4)&(hi-lo>1.5);return mx[ok],np.minimum(m[ok],20)**.5
def cost(M,W,w,cam,mid,dx,dz,t,cap=2.0):
    a=math.radians(t);R=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]]);P=(W-mid)@R.T+mid;C=(cam-mid)@R.T+mid
    dx,dz=np.atleast_1d(dx),np.atleast_1d(dz)
    d=np.minimum(M.at(M.d,P[:,0]+dx[:,None],P[:,1]+dz[:,None]),cap)@w/w.sum()
    return d+1.0*(M.at(M.deep,C[:,0]+dx[:,None],C[:,1]+dz[:,None])>.5).mean(1)
def lay(M,W,w,cam,reach=12,turn=4):
    mid=cam.mean(0);s=np.arange(-reach,reach+.1,.75);gx,gz=(q.ravel() for q in np.meshgrid(s,s));best=[]
    for t in np.arange(-turn,turn+.1,1):
        c=cost(M,W,w,cam,mid,gx,gz,t);best+=[(c[i],gx[i],gz[i],t) for i in np.argsort(c)[:12]]
    full={}
    b=min(best);x,z,t=b[1:]
    for st,sr in((.375,.5),(.2,.25)):
        s=np.arange(-3,3.1)*st;ax,az=(q.ravel() for q in np.meshgrid(s,s));r=[]
        for u in np.arange(-3,3.1)*sr:
            c=cost(M,W,w,cam,mid,x+ax,z+az,t+u);i=int(c.argmin());r.append((c[i],x+ax[i],z+az[i],t+u))
        _,x,z,t=min(r)
    c=cost(M,W,w,cam,mid,gx,gz,t);v=float(min(r)[0]);far=np.hypot(gx-x,gz-z)
    zero=float(cost(M,W,w,cam,mid,0.,0.,0.)[0])
    flat=far[c<v+.08*(2-v)].max() if (c<v+.08*(2-v)).any() else 0.
    second=float(c[far>3].min())
    return dict(dx=float(x),dz=float(z),turn=float(t),left=v,was=zero,second=second,flat=float(flat),n=len(W))
if __name__=='__main__':
    n=sys.argv[1];r=pickle.load(open(n+'.pkl','rb'));M=Map(n,r['half'])
    for c in sorted(r['clouds'],key=lambda c:-len(c['photos'])):
        W,w=walls(c,r['half'])
        if len(W)<60: continue
        f=lay(M,W,w,c['A'][:,:2]);d=r['photos'][c['photos'][0]]
        print(c['id'][-5:],d['camera_type'][:5],(d.get('make') or '')[:8],len(c['photos']),{k:round(v,2) for k,v in f.items()})
