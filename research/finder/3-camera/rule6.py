import json,glob,math,numpy as np,sys
def L(g):
    o={}
    for f in glob.glob(g):o.update(json.load(open(f)))
    return o
S=json.load(open('c/SEALED.json'));O=json.load(open('c/w/dens2.json'))
def hd(s):v=np.array(s['R']).T@[0,0,1];return math.degrees(math.atan2(v[0],v[1]))%360,math.degrees(math.asin(v[2]/np.linalg.norm(v)))
def ll(k,xy):o=O[k][0]['computed_geometry']['coordinates'];return o[1]+xy[1]/111320,o[0]+xy[0]/(111320*math.cos(math.radians(o[1])))
def fr(x):
    try:return float(x)
    except Exception:a,b=str(x).split('/');return float(a)/float(b)
P=L('c/w/p2L_*.json');M=L('c/w/monoL_*.json');B=json.load(open('c/w/bestall.json'))
for k,r in sorted(P.items(),key=lambda t:int(t[0])):
    g=S[int(k)-1];n=int(k);nm=('own %d'%(n-100)) if n<300 else 'CTRL %d'%(n-300)
    if 'apart' not in r:print(nm,'score',B[k][0],'no camera',{m:r[m]['inl'] for m in('loma','romav2') if m in r},'nolens' if r.get('nolens') else '');continue
    i=min(r['loma']['inl'],r['romav2']['inl']);d=math.dist(r['loma']['xy'][:2],M[k]['pool'][2]) if k in M else 99
    a,b=ll(k,r['loma']['xy']);gd=math.hypot((a-g['lat'])*111320,(b-g['lon'])*111320*math.cos(math.radians(a)));h,e=hd(r['loma']);dh=abs((h-fr(g['dir'])+180)%360-180)
    A=r['apart']<=3 and i>=25 and r['n']>=8 and r['s80']<=5;D=i>=25 and r['apart']<=8 and d<=12 and r['n']>=8 and r['s80']<=10;G1=A or D;ph=gd<=30 and dh<=30;G2=G1 and ph;G3=i>=25 and r['apart']<=8 and r['n']>=8 and r['s80']<=10 and ph
    print(nm,'score',B[k][0],'G1' if G1 else '--',('A' if A else '')+('D' if D else ''),'G2' if G2 else '--','G3' if G3 else '--','inl',r['loma']['inl'],r['romav2']['inl'],'apart',round(r['apart'],1),'halves',r['n'],round(r['s80'],1),'depth',round(d,1),'gps',round(gd,1),'compass',round(dh),'pitch',round(e),'f',round(r['loma']['f'],2))
