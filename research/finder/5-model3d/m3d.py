import sys,json,math,time,glob,os,numpy as np,cv2,torch
sys.path.insert(0,'/tmp/w/eg');from sel import *
from PIL import Image;Image.MAX_IMAGE_PIXELS=None
import embreex.rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
M='/tmp/w/eg/x/egenioussBench/meshes/';C='/tmp/w/eg/npz/';O=np.array([603800.,5792550.,0.])
F=1039.55;PX=(480.036,635.379);DC=np.array([.0920696,-.1442057,.00071974,.00030026,.0911841])
def tiles():
    os.makedirs(C,exist_ok=True)
    for f in sorted(glob.glob(M+'*.obj')):
        o=C+os.path.basename(f)[:-4]+'.npz'
        if os.path.exists(o):continue
        V,T,I=[],[],[]
        for l in open(f):
            if l[:2]=='v ':V.append([float(x) for x in l.split()[1:4]])
            elif l[:3]=='vt ':T.append([float(x) for x in l.split()[1:3]])
            elif l[:2]=='f ':
                a=[x.split('/') for x in l.split()[1:4]];I.append([int(x[0])-1 for x in a]+[int(x[1])-1 for x in a])
        np.savez(o,v=np.float32(np.array(V)-O),t=np.float32(T),i=np.int32(I))
class Model:
    def __init__(s,mid,r=330):
        s.v,s.t,s.i,s.tx,s.im=[],[],[],[],[];n=0;m=0
        for f in sorted(glob.glob(C+'*.npz')):
            z=np.load(f);v=z['v']
            if np.linalg.norm(np.maximum(np.maximum(v[:,:2].min(0)-mid,mid-v[:,:2].max(0)),0))>r:continue
            s.v.append(v);s.t.append(z['t']);i=z['i'].copy();i[:,:3]+=n;i[:,3:]+=m;n+=len(v);m+=len(z['t']);s.i.append(i);s.tx.append(np.full(len(i),len(s.im),np.int16));s.im.append(np.asarray(Image.open(M+os.path.basename(f)[:-4]+'_00000_Diffuse.jpg').convert('RGB')))
        s.v,s.t,s.i,s.tx=map(np.concatenate,(s.v,s.t,s.i,s.tx));s.sc=rs.EmbreeScene();s.g=TriangleMesh(s.sc,s.v,s.i[:,:3].copy())
    def cast(s,o,d):
        r=s.sc.run(np.float32(o),np.float32(d),output=1);k=r['primID'];ok=k>=0;return ok,k,r['u'],r['v'],r['tfar']
    def ground(s,xy):
        # lowest upward face under the point that has open sky to eye height: take the last hit from above, but skip roofs by looking around for the lowest level
        P=np.array([[xy[0]+a,xy[1]+b,300.] for a in np.arange(-6,6.1,1.5) for b in np.arange(-6,6.1,1.5)]);ok,k,u,v,t=s.cast(P,np.tile([[0,0,-1.]],(len(P),1)));z=300-t[ok];return (float(np.percentile(z,15)) if len(z) else float(np.percentile(s.v[:,2],20))),P[ok],z
    def draw(s,R,c,size=(600,800)):
        # R rows: camera right, down, forward in world; c position
        w,h=size;sc=w/960;f=F*sc;x,y=np.meshgrid((np.arange(w)+.5-w/2)/f,(np.arange(h)+.5-h/2)/f);d=np.stack([x,y,np.ones_like(x)],-1).reshape(-1,3)@R;ok,k,u,v,t=s.cast(np.tile(c,(len(d),1)),d)
        P=np.full((len(d),3),np.nan,np.float32);im=np.full((len(d),3),200,np.uint8);kk=k[ok];a=s.i[kk];uu,vv=u[ok][:,None],v[ok][:,None];P[ok]=s.v[a[:,0]]*(1-uu-vv)+s.v[a[:,1]]*uu+s.v[a[:,2]]*vv;q=s.t[a[:,3]]*(1-uu-vv)+s.t[a[:,4]]*uu+s.t[a[:,5]]*vv;tx=s.tx[kk];col=np.zeros((len(kk),3),np.uint8)
        od=np.argsort(tx,kind='stable');U,st=np.unique(tx[od],return_index=True)
        for j,g in zip(U,np.split(od,st[1:])):
            H,W=s.im[j].shape[:2];col[g]=s.im[j][np.clip(((1-q[g,1])*H).astype(int),0,H-1),np.clip((q[g,0]*W).astype(int),0,W-1)]
        im[ok]=col;return im.reshape(h,w,3),P.reshape(h,w,3)
def look(yaw,pitch=0):
    y,p=math.radians(yaw),math.radians(pitch);f=np.array([math.sin(y)*math.cos(p),math.cos(y)*math.cos(p),math.sin(p)]);r=np.array([math.cos(y),-math.sin(y),0.]);return np.stack([r,np.cross(f,r),f])
class Match:
    def __init__(s,n='loma'):
        from vismatch import get_matcher;s.m=get_matcher(n,device='cpu')
    def __call__(s,a,b):
        t=lambda x:torch.from_numpy(x.copy()).permute(2,0,1).float()/255
        try:
            with torch.inference_mode():r=s.m(t(a),t(b))
        except (IndexError,RuntimeError):return np.zeros((0,2)),np.zeros((0,2))   # an empty view has no points to compare
        return np.asarray(r['matched_kpts0'],float).reshape(-1,2),np.asarray(r['matched_kpts1'],float).reshape(-1,2)
def pnp0(p,X):
    K=np.array([[F,0,PX[0]],[0,F,PX[1]],[0,0,1.]])
    if len(p)<8:return None
    u=cv2.undistortPoints(p[:,None],K,DC,P=K)[:,0];ok,r,t,i=cv2.solvePnPRansac(X,u,K,None,iterationsCount=5000,reprojectionError=6.,confidence=.9999,flags=cv2.SOLVEPNP_EPNP if len(p)<6 else cv2.SOLVEPNP_SQPNP)
    if not ok or i is None or len(i)<8:return None
    i=i[:,0];r,t=cv2.solvePnPRefineLM(X[i],u[i],K,None,r,t);e=np.linalg.norm(cv2.projectPoints(X,r,t,K,None)[0][:,0]-u,axis=1);i=np.flatnonzero(e<6)
    if len(i)<8:return None
    r,t=cv2.solvePnPRefineLM(X[i],u[i],K,None,r,t);R=cv2.Rodrigues(r)[0];return R,(-R.T@t)[:,0],i
def pnp(*a,**k):
    # OpenCV's solver aborts on degenerate points (all on one line): that is 'no camera', not a crash
    try:return pnp0(*a,**k)
    except cv2.error:return None
def pts(M,m,ph,R,c):
    H,W=ph.shape[:2];im,P=M.draw(R,c,(W,H));a,b=m(ph,im)
    if not len(a):return np.zeros((0,2)),np.zeros((0,3))
    q=np.clip(b.astype(int),0,[W-1,H-1]);X=P[q[:,1],q[:,0]];g=np.isfinite(X[:,0]);return a[g]*960/W,np.float64(X[g])
def solve(M,m,ph,xy,log=None):
    best=None
    for ring in(0,1):
        for s in([(0,0)] if ring==0 else [(12,0),(0,12),(-12,0),(0,-12)]):
            c=np.array([xy[0]+s[0],xy[1]+s[1],0.]);c[2]=M.ground(c[:2])[0]+1.6;L=[]
            for yaw in range(0,360,30):
                p,X=pts(M,m,ph,look(yaw),c);r=pnp(p,X);L.append((len(r[2]) if r else 0,yaw,r,p,X))
            L.sort(key=lambda x:-x[0])
            if L[0][0] and (best is None or L[0][0]>best[0]):best=(*L[0],c)
        if best and best[0]>=30:break
    if best is None:return None
    o={'first':best[0],'yaw0':best[1]};r=best[2];tr=[]
    for k in range(3):
        if np.linalg.norm(r[1][:2]-xy)>80:break
        p,X=pts(M,m,ph,r[0],r[1]);q=pnp(p,X)
        if q is None:break
        tr.append(float(np.linalg.norm(q[1]-r[1])));r=q;o['inl']=len(q[2]);o['all']=len(p);keep=(p,X)
    if not tr:return o
    p,X=keep;I=r[2];x=p[I,0];h=[]
    for g in(p[:,0]<np.median(x),p[:,0]>=np.median(x),p[:,1]<np.median(p[I,1]),p[:,1]>=np.median(p[I,1])):
        g=g&np.isin(np.arange(len(p)),I);q=pnp(p[g],X[g]);h.append(float(np.linalg.norm(q[1]-r[1])) if q else 99.)
    o.update(move=tr,half=h,c=r[1].tolist(),R=r[0].tolist());return o
