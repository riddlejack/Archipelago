# get.py NAME LAT LON HALF : solved street photos of a square and the wall points of their drives -> NAME.pkl
import json,sys,pickle,zlib,math,urllib.request,urllib.parse,collections,numpy as np
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,'/home/user/Archipelago') # (the repo, for photocopy/geo.py)
from photocopy.geo import Frame
UA={'User-Agent':'landmark-test/0.1'}
def g(u,n=3):
    for i in range(n):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read()
        except Exception as e:
            if i==n-1: return None
F='id,sequence,captured_at,camera_type,camera_parameters,make,model,geometry,computed_geometry,computed_altitude,computed_rotation,computed_compass_angle,quality_score,width,height,thumb_1024_url,thumb_2048_url,sfm_cluster'
def rot(v):
    a=np.linalg.norm(v)
    if a<1e-9: return np.eye(3)
    x,y,z=np.asarray(v)/a;K=np.array([[0,-z,y],[z,0,-x],[-y,x,0]]);return np.eye(3)+math.sin(a)*K+(1-math.cos(a))*K@K
def gather(lat,lon,half):
    f=Frame(lat,lon);n=max(1,round(half/64));E=np.linspace(-half,half,n+1)
    def piece(q):
        i,j=q;la,lo=f.latlon(np.array([E[i],E[i+1]]),np.array([E[j+1],E[j]]))
        b=g('https://graph.mapillary.com/images?'+urllib.parse.urlencode(dict(bbox='%.6f,%.6f,%.6f,%.6f'%(lo[0],la[0],lo[1],la[1]),limit=1000,fields=F)));return json.loads(b)['data'] if b else []
    with ThreadPoolExecutor(8) as p: P={d['id']:d for r in p.map(piece,[(i,j) for i in range(n) for j in range(n)]) for d in r}
    P={k:d for k,d in P.items() if d.get('computed_geometry') and d.get('computed_rotation') and (d.get('geometry') or {}).get('coordinates')!=d['computed_geometry']['coordinates']}
    C=collections.defaultdict(list)
    for d in P.values():
        lo,la=d['computed_geometry']['coordinates'];x,z=f.xz(la,lo);d['x'],d['z']=float(x),float(z);lo,la=d['geometry']['coordinates'];x,z=f.xz(la,lo);d['gx'],d['gz']=float(x),float(z)
        c=d.get('sfm_cluster') or {}
        if c.get('url'): C[c['id']].append(d)
    def cloud(k):
        b=g(C[k][0]['sfm_cluster']['url'])
        if not b: return None
        try: b=zlib.decompress(b)
        except zlib.error: pass
        c=json.loads(b);c=c[0] if isinstance(c,list) else c;S=c['shots'];A=[];B=[]
        r=c['reference_lla'];fr=Frame(r['latitude'],r['longitude'])
        def world(p): # east, north, up of the cloud -> x (east), z (south) here
            la,lo=fr.latlon(p[:,0],-p[:,1]);x,z=f.xz(la,lo);return np.stack([x,z,p[:,2]],1)
        T={(q.get('skey'),round(q['capture_time']*1000)):q for q in S.values()}
        for d in C[k]:
            s=T.get((d['sequence'],d['captured_at']))
            if s: A.append(-rot(s['rotation']).T@np.array(s['translation']));B.append((d['x'],d['z'],d.get('computed_altitude') or 0))
        if not A or not c['points']: return None
        A=world(np.array(A));B=np.array(B);X=world(np.array([q['coordinates'] for q in c['points'].values()]))
        return dict(id=k,photos=[d['id'] for d in C[k]],shots=len(S),A=A,B=B,X=X)
    with ThreadPoolExecutor(8) as p: K=[c for c in p.map(cloud,list(C)) if c]
    return dict(at=(lat,lon),half=half,photos=P,clouds=K)
if __name__=='__main__':
    n,la,lo,h=sys.argv[1],*map(float,sys.argv[2:5]);r=gather(la,lo,h);pickle.dump(r,open(n+'.pkl','wb'))
    print(n,len(r['photos']),'photos',len(r['clouds']),'clouds')
    for c in sorted(r['clouds'],key=lambda c:-len(c['photos']))[:12]:
        d=c['B'][:,:2]-c['A'][:,:2];print(c['id'],len(c['photos']),'of',c['shots'],'points',len(c['X']),'offset to computed',np.median(d,0).round(2),'spread',np.abs(d-np.median(d,0)).max().round(2),'up',np.median(c['B'][:,2]-c['A'][:,2]).round(1))
