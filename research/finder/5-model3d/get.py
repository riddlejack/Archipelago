import json,urllib.request,math,os,sys,urllib.parse
from concurrent.futures import ThreadPoolExecutor as P
import numpy as np
def rd(u):
    for i in range(3):
        try:return urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'photo-research/1.0'}),timeout=40).read()
        except Exception as e:err=e
    print('fail',u[-80:],err);return None
def ecef(la,lo,h=0):
    a=6378137.;e=6.69437999014e-3;la,lo=math.radians(la),math.radians(lo);N=a/math.sqrt(1-e*math.sin(la)**2);return np.array([(N+h)*math.cos(la)*math.cos(lo),(N+h)*math.cos(la)*math.sin(lo),(N*(1-e)+h)*math.sin(la)])
def near(bv,T,la,lo,r):
    if 'region' in bv:
        w,s,e,n=[math.degrees(x) for x in bv['region'][:4]];dx=max(w-lo,lo-e,0)*111320*math.cos(math.radians(la));dy=max(s-la,la-n,0)*111320;return math.hypot(dx,dy)<r
    if 'box' in bv:
        b=np.array(bv['box']);c=(T@np.r_[b[:3],1])[:3];p=ecef(la,lo,200)-c;A=[T[:3,:3]@b[3+3*i:6+3*i] for i in range(3)];d=[max(abs(p@a/np.linalg.norm(a))-np.linalg.norm(a),0) for a in A];return np.linalg.norm(d)<r+150
    s=bv['sphere'];c=(T@np.r_[s[:3],1])[:3];return np.linalg.norm(ecef(la,lo,200)-c)<s[3]+r+150
def walk(u,la,lo,r):
    front=[(u,None,np.eye(4))];leaves=[];n=0
    with P(12) as p:
        while front:
            D=list(p.map(lambda x:rd(x[0]),front));nx=[]
            for (u,_,T),raw in zip(front,D):
                if not raw:continue
                n+=1
                def go(t,T):
                    if 'transform' in t:T=T@np.array(t['transform']).reshape(4,4).T
                    if not near(t['boundingVolume'],T,la,lo,r):return
                    c=t.get('content') or {};q=c.get('uri') or c.get('url');ch=t.get('children') or []
                    if q and q.split('?')[0].endswith('.json'):nx.append((urllib.parse.urljoin(u,q),None,T))
                    elif q and not ch:leaves.append((urllib.parse.urljoin(u,q),T,t.get('geometricError')))
                    for k in ch:go(k,T)
                go(json.loads(raw)['root'],T)
            front=nx;print('level',n,'json; next',len(front),'leaves',len(leaves),flush=True)
    return leaves
if __name__=='__main__':
    la,lo,r,o=float(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4]),sys.argv[5];os.makedirs(o,exist_ok=True);L=walk(sys.argv[1],la,lo,r);print(len(L),[x[2] for x in L[:5]],L[:1])
    json.dump([(u,T.tolist()) for u,T,_ in L],open(o+'/leaves.json','w'))
    def dl(i):
        b=rd(L[i][0]);
        if b:open(f'{o}/{i}.b3dm','wb').write(b)
        return len(b or b'')
    with P(12) as p:s=list(p.map(dl,range(len(L))));print(sum(s)/1e6,'MB')
