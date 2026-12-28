# pose from saved matches by intersecting relative-pose bearings. python geo.py lg|<folder prefix>
import json,sys,os,math,itertools,numpy as np,cv2,poselib
from PIL import Image
MODE=sys.argv[1];o=json.load(open('w/meter.json'));src=json.load(open('w/meter_lg.json'))
def enu(d,o0):
    x,y=d['computed_geometry']['coordinates'];return np.array([(x-o0[0])*111320*math.cos(math.radians(o0[1])),(y-o0[1])*111320,d.get('computed_altitude') or 0.])
def norm(k,size,d,f=None):
    s=max(size);u=(k-np.array(size)/2+.5)/s;c=d['camera_parameters'];k1=c[1] if len(c)>1 else 0;k2=c[2] if len(c)>2 else 0;y=u/(f or c[0])
    if d['camera_type']=='fisheye':
        r=np.linalg.norm(y,axis=1);t=r.copy()
        for _ in range(8):t=r/(1+t*t*(k1+t*t*k2))
        return y*(np.tan(np.clip(t,0,1.4))/np.maximum(r,1e-9))[:,None]
    z=y.copy()
    for _ in range(8):r=(z**2).sum(1,keepdims=True);z=y/(1+r*(k1+r*k2))
    return z
cam={'model':'PINHOLE','width':2,'height':2,'params':[1.,1.,0.,0.]}
sz={}
def size(i):
    if i not in sz:sz[i]=Image.open(f'w/mt/{i}.jpg').size
    return sz[i]
def solve(j,known=True):
    r,q,refs=o[j];refs=[refs[i] for i in np.random.default_rng(j).permutation(len(refs))[:60]];D={d['id']:d for d in refs};o0=q['computed_geometry']['coordinates'];B=[]
    for i,_,_ in src[str(j)]['pairs']:
        d=refs[i];f=f"w/mm/{MODE}_{j}_{d['id']}.npz"
        if not os.path.exists(f):print('missing',f);continue
        z=np.load(f);a,b=z['a'].astype(float),z['b'].astype(float)
        if len(a)<15:continue
        x=norm(b,size(d['id']),d);y=norm(a,size(q['id']),q)
        p,inf=poselib.estimate_relative_pose(x,y,cam,cam,{'max_epipolar_error':.003,'max_iterations':5000},{})
        n=int(inf['num_inliers'])
        if n<15:continue
        R=p.R;Rr=cv2.Rodrigues(np.array(d['computed_rotation']))[0];c=-R.T@p.t;w=Rr.T@c
        # parallax: homography-like (pure rotation) check
        ang=np.degrees(np.median([np.arccos(np.clip(u@v,-1,1)) for u,v in zip((lambda e:e/np.linalg.norm(e,axis=1,keepdims=True))(np.c_[x,np.ones(len(x))]@R.T),(lambda e:e/np.linalg.norm(e,axis=1,keepdims=True))(np.c_[y,np.ones(len(y))]))]))
        B.append({'n':n,'C':enu(d,o0),'w':w/np.linalg.norm(w),'R':R@Rr,'par':ang})
    if not B:return None
    qp=enu(q,o0);best=None
    A=lambda R1,R2:math.degrees(math.acos(max(-1,min(1,(np.trace(R1@R2.T)-1)/2))))
    # near-zero parallax => query is at the reference
    for g in B:
        sup=[h for h in B if A(g['R'],h['R'])<5];s=sum(h['n'] for h in sup)
        if best is None or s>best[0]:best=(s,sup)
    s,sup=best;P=None
    if len(sup)>=2:
        def ls(H):
            M=np.zeros((2,2));v=np.zeros(2)
            for h in H:
                w=h['w'][:2];w=w/max(np.linalg.norm(w),1e-9);Q=(np.eye(2)-np.outer(w,w))*h['n'];M+=Q;v+=Q@h['C'][:2]
            return np.linalg.solve(M+1e-6*np.eye(2),v),np.linalg.cond(M)
        bb=None
        for g,h in itertools.combinations(sup,2):
            c,k=ls([g,h])
            if k>400:continue
            def ok(e):
                v=c-e['C'][:2];n=np.linalg.norm(v)
                return n<1.5 or (v@e['w'][:2]/n/max(np.linalg.norm(e['w'][:2]),1e-9))>math.cos(math.radians(8))
            I=[e for e in sup if ok(e)]
            sc=sum(e['n'] for e in I)
            if len(I)>=2 and (bb is None or sc>bb[0]):bb=(sc,I)
        if bb:
            c,k=ls(bb[1]);P=(c,len(bb[1]),bb[0])
    g=max(sup,key=lambda h:h['n'])
    return {'refs':len(B),'agree':len(sup),'agree_n':s,'bearing_err':None if P is None else float(np.linalg.norm(P[0]-qp[:2])),'used':0 if P is None else P[1],'used_n':0 if P is None else P[2],'best_n':g['n'],'best_d':float(np.linalg.norm(g['C'][:2]-qp[:2])),'rot_err':A(g['R'],cv2.Rodrigues(np.array(q['computed_rotation']))[0])}
if __name__=='__main__':
    out={}
    for j in sorted(src,key=int):
        r=solve(int(j));out[j]=r
        if r and '-v' in sys.argv:print(j,{k:(round(v,1) if isinstance(v,float) else v) for k,v in r.items()},'| pnp known',src[j]['errk'] and round(src[j]['errk'],1),src[j]['inlk'])
    json.dump(out,open(f'w/geo_{MODE}.json','w'))
