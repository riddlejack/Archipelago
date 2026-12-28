# second pass: first street photos plus the ones fetched around the first estimate, same cutoffs. python p2.py PART OF
import json,sys,os,math,random,numpy as np,time
PART,OF=int(sys.argv[1]),int(sys.argv[2])
import hol2,ba
from PIL import Image
O3=json.load(open('w/dens3.json')) if os.path.exists('w/dens3.json') else {};M3={n:f for n,k,i,c,f in json.load(open('w/d3.json'))} if O3 else {}
def refs(k):
    p=hol2.km[int(k)];r=[];ids=set()
    for i,d in enumerate(hol2.O[k]):r.append((f'{p}-d{i:02d}','cl2','pk2',d,hol2.meta.get(f'{p}-d{i:02d}',(0,0,0,None))[3]));ids.add((d['id'],round((d['crop'] or 0)/20)))
    for i,d in enumerate(O3.get(k,[])):
        if (d['id'],round((d['crop'] or 0)/20)) in ids:continue
        r.append((f'{p}-e{i:02d}','cl3','pk3',d,M3.get(f'{p}-e{i:02d}')))
    return r
def load(k,m,mn,cell=8,only3=False):
    o0=hol2.O[k][0]['computed_geometry']['coordinates'];G={};C={};sq={};RF=refs(k)
    for i,(n,cl,pk,d,f) in enumerate(RF):
        fn=f'{cl}/matches/{m}/{n}.npz'
        if not os.path.exists(fn) or not d.get('computed_rotation'):continue
        z=np.load(fn)
        if int(z['agreeing'])<mn:continue
        sz=Image.open(f'{pk}/{n}.jpg').size;R,nf=hol2.cam_of(d,d['crop'],f,sz);C[i]=(R,hol2.geo.enu(d,o0));sq[i]=d['sequence']
        for x,y in zip(z['a']/32.,nf(z['b']/32.)):G.setdefault((round(x[0]/cell),round(x[1]/cell)),{}).setdefault(i,(x,y))
    return ba.tracks(G),C,sq,Image.open(f'pk/{hol2.km[int(k)]}.jpg').size,len(RF)
def sub(T,keep):return [(x,q) for x,L in T for q in [[v for v in L if v[0] in keep]] if len(q)>=2]
def lens(k):
    t=hol2.T[int(k)-1]
    try:f=float(t.get('f35') or 0);a=max(int(t['w']),int(t['h']))/min(int(t['w']),int(t['h']))
    except Exception:return None
    return f/35.3 if f>0 and min(abs(a-4/3),abs(a-16/9))<.02 else None
LENS=bool(os.environ.get('LENS'))
def full(k,mn=(30,300),halves=6):
    r={};P=[];nr=lens(k) if LENS else None
    if LENS and not nr:return {'n':0,'nolens':1}
    r['near']=nr
    for m,n in(('loma',mn[0]),('romav2',mn[1])):
        T,C,sq,sz,N=load(k,m,n);r['refs_'+m]=len(C)
        if len(C)<2 or len(T)<12:continue
        s=ba.run(T,C,sq,sz,near=nr)
        if s:r[m]=s
        ids=sorted(C)
        for t in range(halves):
            keep=set(random.Random(t).sample(ids,max(3,len(ids)//2)) if len(ids)>3 else ids[:2]);c={i:C[i] for i in keep}
            if len(c)<2:continue
            try:s=ba.run(sub(T,keep),c,sq,sz,rounds=3,maxp=150,near=nr)
            except Exception:s=None
            if s and s['inl']>=15:P.append(s['xy'][:2])
    r['n']=len(P)
    if P:P=np.array(P);e=np.sort(np.linalg.norm(P-np.median(P,0),axis=1));r['s80']=float(e[max(0,int(.8*len(e))-1)])
    if 'loma' in r and 'romav2' in r:r['apart']=math.dist(r['loma']['xy'][:2],r['romav2']['xy'][:2])
    return r
def ok(r):return 'apart' in r and r['apart']<=3 and min(r['loma']['inl'],r['romav2']['inl'])>=25 and r['n']>=8 and r['s80']<=5
def ll(k,xy):o=hol2.O[k][0]['computed_geometry']['coordinates'];return o[1]+xy[1]/111320,o[0]+xy[0]/(111320*math.cos(math.radians(o[1])))
if __name__=='__main__':
    out={};W=os.environ.get('OUT','p2')
    for k in list(hol2.O)[PART::OF]:
        t=time.time()
        try:r=full(k)
        except Exception as e:print(k,repr(e)[:200],flush=True);continue
        out[k]=r;g=hol2.T[int(k)-1]
        print(k,'PASS' if ok(r) else '----',r.get('refs_loma'),r.get('refs_romav2'),{m:(r[m]['pts'],r[m]['inl'],round(r[m]['f'],2),'tag',round(hol2.hv(*ll(k,r[m]['xy']),g['lat'],g['lon']))) for m in('loma','romav2') if m in r},'apart',r.get('apart') and round(r['apart'],1),'half',r['n'],r.get('s80') and round(r['s80'],1),round(time.time()-t),flush=True)
        json.dump(out,open(f'w/{W}_{PART}.json','w'))
