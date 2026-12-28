# camera from matches25: python sc25.py PART OF DIR
import sys,json,glob,os,math,random,numpy as np,cv2
sys.path.insert(0,'/tmp/w/r');os.environ['OMP_NUM_THREADS']='1';import ba
PART,OF,DIR=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
S={s['n']:s for s in json.load(open('/tmp/w/f/SEALED.json'))};E={}
for f in glob.glob('/tmp/w/j/e1_?.json'):E.update(json.load(open(f)))
def enu(d,o):x,y=d['computed_geometry']['coordinates'];return np.array([(x-o[1])*111320*math.cos(math.radians(o[0])),(y-o[0])*111320,d.get('computed_altitude') or 0.])
def norm(k,size,d):
    u=(k-np.array(size)/2+.5)/max(size);c=d['camera_parameters'];k1=c[1] if len(c)>1 else 0;k2=c[2] if len(c)>2 else 0;y=u/c[0]
    if d['camera_type']=='fisheye':
        r=np.linalg.norm(y,axis=1);t=r.copy()
        for _ in range(8):t=r/(1+t*t*(k1+t*t*k2))
        return y*(np.tan(np.clip(t,0,1.4))/np.maximum(r,1e-9))[:,None]
    z=y.copy()
    for _ in range(8):r=(z**2).sum(1,keepdims=True);z=y/(1+r*(k1+r*k2))
    return z
def cam(d,yaw,size):
    R=cv2.Rodrigues(np.array(d['computed_rotation'],float))[0]
    if yaw is None:return R,lambda uv:norm(uv,size,d)
    a=math.radians(yaw);Y=np.array([[math.cos(a),0,math.sin(a)],[0,1,0],[-math.sin(a),0,math.cos(a)]]);F=.5/math.tan(math.radians(42.5))*size[0];return Y.T@R,lambda uv:(uv-np.array(size)/2+.5)/F
def lens(t):
    try:f=float(t.get('f35') or 0);a=max(int(t['w']),int(t['h']))/min(int(t['w']),int(t['h']))
    except Exception:return None
    return f/35.3 if f>0 and min(abs(a-4/3),abs(a-16/9))<.02 else None
def outs(a,L):
    if not len(a):return 0
    q=a[::max(1,len(a)//80)];s=.25*L;t=.15*L;return min(len(a)-max(int(((abs(a[:,0]-x)<s/2)&(abs(a[:,1]-y)<s/2)).sum()) for x,y in q),len(a)-max(int((abs(a[:,0]-x)<t/2).sum()) for x,y in q))
def load(z,info,D,o,m,mn):
    G={};C={};sq={}
    for i,(mid,yaw,w,h) in enumerate(info):
        k=f'{m}_{i}_n'
        if k not in z or int(z[k][1])<mn or mid not in D:continue
        d=D[mid];R,nf=cam(d,yaw,(w,h));C[i]=(R,enu(d,o));sq[i]=d['sequence']
        for x,y in zip(z[f'{m}_{i}_a']/32.,nf(z[f'{m}_{i}_b']/32.)):G.setdefault((round(x[0]/12),round(x[1]/12)),{}).setdefault(i,(x,y))
    return ba.tracks(G),C,sq
def one(f):
    n=os.path.basename(f)[:-4];k=int(n[1:4])-100;w=n[5:];z=dict(np.load(f));info=json.loads(str(z['info']));r=E[str(k)][w];o=r['at'];D={d['id']:d for d in r['refs']};sz=tuple(int(x) for x in z['photo']);t=S[k];nr=lens(t)
    out={'lens':nr,'views':len(info)}
    for m in('loma800','loma1280','romav2800'):
        v=[(int(z[f'{m}_{i}_n'][1]),i) for i in range(len(info)) if f'{m}_{i}_n' in z];v.sort(reverse=True)
        if v:out['best_'+m]=v[0][0];out['guard_'+m]=max([a for a,i in v[:12] if outs(z[f'{m}_{i}_a']/32.,max(sz))>=20],default=0)
    H={};
    for m,mn in(('loma800',20),('loma1280',20),('romav2800',250)):
        T,C,sq=load(z,info,D,o,m,mn);out['refs_'+m]=len(C)
        if len(C)<2 or len(T)<12:continue
        s=ba.run(T,C,sq,sz,near=nr)
        if not s:continue
        out[m]=s;ids=sorted(C);P=[]
        for q in range(6):
            keep=set(random.Random(q).sample(ids,max(3,len(ids)//2)) if len(ids)>3 else ids[:2]);c={i:C[i] for i in keep};T2=[(x,l) for x,L in T for l in [[a for a in L if a[0] in keep]] if len(l)>=2]
            if len(c)<2 or len(T2)<12:continue
            try:s=ba.run(T2,c,sq,sz,rounds=3,maxp=150,near=nr)
            except Exception:s=None
            if s and s['inl']>=15:P.append(s['xy'][:2])
        H[m]=P
        W=[];Q=sorted(set(sq[i] for i in C))
        for dr in Q if len(Q)>1 else []:        # leave one whole drive out
            c={i:C[i] for i in C if sq[i]!=dr};T2=[(x,l) for x,L in T for l in [[a for a in L if a[0] in c]] if len(l)>=2]
            try:s2=ba.run(T2,c,sq,sz,rounds=3,maxp=150,near=nr) if len(c)>=2 and len(T2)>=12 else None
            except Exception:s2=None
            W.append(math.dist(s2['xy'][:2],out[m]['xy'][:2]) if s2 and s2['inl']>=15 else 99.)
        out['drives_'+m]=[len(Q),max(W) if W else None]
    L=max(('loma800','loma1280'),key=lambda m:out.get(m,{'inl':-1})['inl']);out['L']=L;P=np.array(H.get(L,[])+H.get('romav2800',[]));out['n']=len(P)
    if len(P):e=np.sort(np.linalg.norm(P-np.median(P,0),axis=1));out['s80']=float(e[max(0,int(.8*len(e))-1)])
    if L in out and 'romav2800' in out:
        a=out[L]['xy'][:2];b=out['romav2800']['xy'][:2];out['apart']=math.dist(a,b);out['gps']=math.hypot(*a);out['min']=min(out[L]['inl'],out['romav2800']['inl'])
        R=np.array(out[L]['R']).T@[0,0,1];out['yaw']=math.degrees(math.atan2(R[0],R[1]))%360
        dv=[out.get('drives_'+m) for m in(L,'romav2800')];w=max([d[1] if d and d[1] is not None else 99. for d in dv]);out['drive_shift']=w
        out['N']=out['min']>=25 and out['apart']<=8 and out['n']>=8 and out['s80']<=10 and out['gps']<=15;out['A']=out['min']>=25 and out['apart']<=3 and out['n']>=8 and out['s80']<=5;out['Nd']=out['N'] and w<=10;out['Ad']=out['A'] and w<=5
    return n,out
if __name__=='__main__':
    O={}
    for f in sorted(glob.glob(DIR+'/*.npz'))[PART::OF]:
        try:n,o=one(f)
        except Exception as e:print(f,repr(e)[:200],flush=True);continue
        O[n]=o;print(n,'N' if o.get('N') else '-','A' if o.get('A') else '-',{a:o.get(a) for a in('guard_loma800','guard_loma1280','best_romav2800')},'inl',o.get('min'),'apart',o.get('apart') and round(o['apart'],1),'halves',o['n'],round(o.get('s80',99),1),'drives',o.get('drives_loma800'),o.get('drive_shift') and round(o['drive_shift'],1),'gps',o.get('gps') and round(o['gps'],1),flush=True);json.dump(O,open(f'/tmp/w/j/sc25_{PART}.json','w'),default=float)
