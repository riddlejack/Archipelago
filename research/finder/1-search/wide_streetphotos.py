# list every street photo worth looking at within 1.5 km of either AI's guess, for the photos lost at the search step
import json,sys,runpy,math,random,time,urllib.request
from concurrent.futures import ThreadPoolExecutor as P
import os
A={}
for l in open('guesses.txt'):
    p=l.split()
    if len(p)>3:A[int(p[0])]=(float(p[1]),float(p[2]),float(p[3]))
S=sorted(k for k in A if A[k][2]<=5);print(len(S),'to search wide',flush=True);Rm=1500;H={'User-Agent':'photo-research/1.0'};F='id,is_pano,compass_angle,computed_compass_angle,geometry,computed_geometry,thumb_1024_url,thumb_2048_url'
def tile(c):
    la,lo,h=c;dx=h/111320/math.cos(math.radians(la));dy=h/111320
    for i in range(4):
        try:
            r=json.loads(urllib.request.urlopen(urllib.request.Request(f'https://graph.mapillary.com/images?fields={F}&bbox={lo-dx},{la-dy},{lo+dx},{la+dy}&limit=2000',headers=H),timeout=60).read())['data'];return c,r
        except Exception:time.sleep(1)
    return c,None
out={}
part,of=int(os.environ['P']),int(os.environ['N']);st=0
for k in S[part::of]:
    t=time.time();C=[A[k][:2]]
    Q=[];h=125
    for la,lo in C:
        n=math.ceil(Rm/h)
        for i in range(-n,n+1,2):
            for j in range(-n,n+1,2):
                if math.hypot(i,j)*h<=Rm+h:Q.append((la+i*h/111320,lo+j*h/111320/math.cos(math.radians(la)),h))
    X={};bad=0
    with P(12) as q:
        full=[]
        for c,r in q.map(tile,Q):
            if r is None:bad+=1;continue
            if len(r)>=2000:full.append(c)
            for d in r:X[d['id']]=d
        for c,r in q.map(tile,[(c[0]+a*c[2]/2/111320,c[1]+b_*c[2]/2/111320/math.cos(math.radians(c[0])),c[2]/2) for c in full for a in(-1,1) for b_ in(-1,1)]):
            for d in r or []:X[d['id']]=d
    L=list(X.values());random.seed(k);random.shuffle(L)
    for cell in (15,20,28,40,55):
        seen=set();pk=[];n=0
        for d in sorted(L,key=lambda d:not d.get('is_pano')):
            e=(d.get('computed_geometry') or d['geometry'])['coordinates'];q=(round(e[1]*111320/cell),round(e[0]*111320*math.cos(math.radians(e[1]))/cell));key=q+('p',) if d.get('is_pano') else q+(int((d.get('computed_compass_angle') or d.get('compass_angle') or 0)%360//60),)
            if key in seen or q+('p',) in seen:continue
            seen.add(key);u=d.get('thumb_2048_url') if d.get('is_pano') else d.get('thumb_1024_url')
            if u:pk.append([d['id'],int(bool(d.get('is_pano'))),u,round(e[1],6),round(e[0],6)]);n+=6 if d.get('is_pano') else 1
        if n<=9000:break
    out[k]=pk;json.dump(out,open(f'w/wide_{part}.json','w'));print(k,'centres',len(C),'found',len(L),'picked',len(pk),'views',n,'cell',cell,'bad',bad,round(time.time()-t),flush=True)
