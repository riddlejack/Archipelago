import json,sys,os,math,numpy as np,cv2,poselib,itertools
from PIL import Image
sys.argv=['x','lg'];sys.path.insert(0,'.');import geo
O=json.load(open('w/dens2.json'));meta={n:(k,mid,c,f) for n,k,mid,c,f in json.load(open('w/d2.json'))};km={v:k[:-4] for k,v in json.load(open('w/kitmap.json')).items()};T=json.load(open('SEALED.json'))
def hv(a,b,c,d):return 12742000*math.asin(math.sqrt(math.sin(math.radians(c-a)/2)**2+math.cos(math.radians(a))*math.cos(math.radians(c))*math.sin(math.radians(d-b)/2)**2))
def cam_of(d,crop,f,size):
    R=cv2.Rodrigues(np.array(d['computed_rotation'],float))[0]
    if crop is None:return R,lambda uv:geo.norm(uv,size,d)
    a=math.radians(crop);Y=np.array([[math.cos(a),0,math.sin(a)],[0,1,0],[-math.sin(a),0,math.cos(a)]])  # crop dir -> pano dir
    F=f*size[0];return Y.T@R,lambda uv:(uv-np.array(size)/2+.5)/F
def solve(k,m,mn,only=None,cell=6):
    p=km[int(k)];a0=Image.open(f'pk/{p}.jpg').size;G={};C={};o0=None
    for i,d in enumerate(O[k]):
        n=f'{p}-d{i:02d}';fn=f'cl2/matches/{m}/{n}.npz'
        if not os.path.exists(fn) or (only and d['sequence']!=only):continue
        z=np.load(fn)
        if int(z['agreeing'])<mn:continue
        o0=o0 or O[k][0]['computed_geometry']['coordinates'];sz=Image.open(f'pk2/{n}.jpg').size;R,nf=cam_of(d,d['crop'],meta[n][3],sz);c=geo.enu(d,o0);C[i]=(R,c)
        for x,y in zip(z['a']/32.,nf(z['b']/32.)):G.setdefault((round(x[0]/cell),round(x[1]/cell)),{}).setdefault(i,(x,y))
    X=[];U=[]
    for l in G.values():
        if len(l)<2:continue
        x0=np.median([v[0] for v in l.values()],0);L=[(i,v[1]) for i,v in l.items() if np.linalg.norm(v[0]-x0)<3.5]
        best=None
        for (i,y),(j,w) in itertools.combinations(L[:10],2):
            if np.linalg.norm(C[i][1]-C[j][1])<.7:continue
            A=[]
            for q,v in((i,y),(j,w)):
                P=np.c_[C[q][0],-C[q][0]@C[q][1]];A+=[v[0]*P[2]-P[0],v[1]*P[2]-P[1]]
            h=np.linalg.svd(np.array(A))[2][-1]
            if abs(h[3])<1e-9:continue
            x=h[:3]/h[3];ok=[]
            for q,v in L:
                e=C[q][0]@(x-C[q][1])
                if e[2]>.5 and np.linalg.norm(e[:2]/e[2]-v)<.012:ok.append(q)
            if i in ok and j in ok:
                r1,r2=x-C[i][1],x-C[j][1];an=math.degrees(math.acos(min(1,r1@r2/np.linalg.norm(r1)/np.linalg.norm(r2))))
                if an>1.2 and (best is None or len(ok)>best[0]):best=(len(ok),x)
        if best:X.append(best[1]);U.append(x0)
    r={'refs':len(C),'pts':len(X),'inl':0}
    if len(X)>=12:
        X=np.array(X);U=np.array(U,float);b=None;W=max(a0)
        for f in np.geomspace(.4,6,45)*W:
            ps,inf=poselib.estimate_absolute_pose(U,X,{'model':'SIMPLE_PINHOLE','width':a0[0],'height':a0[1],'params':[f,a0[0]/2,a0[1]/2]},{'max_reproj_error':6.0,'max_iterations':4000},{})
            if b is None or inf['num_inliers']>b[0]:b=(int(inf['num_inliers']),float(f/W),(-ps.R.T@ps.t).tolist(),np.array(inf['inliers']),ps.R.tolist())
        c=b[2];lon=o0[0]+c[0]/(111320*math.cos(math.radians(o0[1])));lat=o0[1]+c[1]/111320;t=T[int(k)-1];dd=np.linalg.norm(X[b[3]]-np.array(c),axis=1)
        r.update(R=b[4],o0=o0,refz=float(np.median([v[1][2] for v in C.values()])),inl=b[0],f=b[1],lat=lat,lon=lon,xy=c,tag=hv(lat,lon,t['lat'],t['lon']),depth=float(np.median(dd)) if len(dd) else None)
    return r
if __name__=='__main__':
    out={}
    for k in O:
        out[k]={'loma':solve(k,'loma',30),'roma':solve(k,'romav2',300)}
        S=sorted({d['sequence'] for d in O[k]});out[k]['seq']=[solve(k,'loma',30,s) for s in S] if len(S)>1 else []
        a,b=out[k]['loma'],out[k]['roma'];sp=math.dist(a['xy'][:2],b['xy'][:2]) if 'xy' in a and 'xy' in b else None
        f=lambda r:(r['refs'],r['pts'],r['inl'],*( (round(r['f'],2),'tag',round(r['tag']),'depth',round(r['depth'] or 0)) if 'f' in r else ()))
        print(k,'LOMA',f(a),'ROMA',f(b),'apart',sp and round(sp,1),'SEQ',[(s['pts'],s['inl'],round(s['f'],2),[round(x,1) for x in s['xy'][:2]]) for s in out[k]['seq'] if 'f' in s],'xy',[round(x,1) for x in a.get('xy',[0,0])[:2]],flush=True)
    json.dump(out,open('w/hol2.json','w'))
