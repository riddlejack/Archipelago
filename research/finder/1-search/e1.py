import json,math,random,sys,gzip,glob,os
from concurrent.futures import ThreadPoolExecutor as P
sys.path.insert(0,'/tmp/w/f');import urllib.request,time
S={s['n']:s for s in json.load(open('/tmp/w/f/SEALED.json'))};N=json.load(open('/tmp/w/f/w/near100.json'));K=[int(k) for k in N if N[k]>0];C={}
for f in glob.glob('/tmp/w/gp/w/l?.json'):
    for k,v in json.load(open(f)).items():C[int(k)]=v['c'][0] if v['c'] else None
FL='id,sequence,computed_geometry,geometry,computed_compass_angle,computed_rotation,computed_altitude,camera_parameters,camera_type,is_pano,captured_at,thumb_1024_url,thumb_2048_url,thumb_original_url,width,height'
def tile(q):
    la,lo,h=q;dx=h/111320/math.cos(math.radians(la));dy=h/111320
    for i in range(5):
        try:return json.loads(urllib.request.urlopen(urllib.request.Request(f'https://graph.mapillary.com/images?fields={FL}&bbox={lo-dx},{la-dy},{lo+dx},{la+dy}&limit=2000',headers={'User-Agent':'photo-research/1.0'}),timeout=90).read())['data']
        except Exception:time.sleep(1+i)
    print('failed tile',flush=True);return []
def pick(la,lo,ex):
    X={}
    for r in P(6).map(tile,[(la+i*30/111320,lo+j*30/111320/math.cos(math.radians(la)),30.5) for i in(-3,-1,1,3) for j in(-3,-1,1,3)]):
        for d in r:X[d['id']]=d
    L=[]
    for d in X.values():
        if not d.get('computed_rotation') or not d.get('computed_geometry') or (not d.get('is_pano') and not d.get('camera_parameters')):continue
        x,y=d['computed_geometry']['coordinates'];m=math.cos(math.radians(la))*111320;r=math.hypot((x-lo)*m,(y-la)*111320)
        if r>120 or ex and math.hypot((x-ex[1])*m,(y-ex[0])*111320)<300:continue
        L.append((r,d,x*m,y*111320))
    random.Random(1).shuffle(L);L.sort(key=lambda t:(t[0]>40,));seen=set();sq={};o=[[],[]];n=[0,0]
    for r,d,x,y in L:
        z=int(r>40);p=bool(d.get('is_pano'));key=(round(x/3),round(y/3),'p' if p else int((d.get('computed_compass_angle') or 0)%360//45))
        if key in seen or sq.get(d['sequence'],0)>=15:continue
        w=6 if p else 1
        if n[z]+w>(60,40)[z]:continue
        seen.add(key);sq[d['sequence']]=sq.get(d['sequence'],0)+w;n[z]+=w;d['r']=r;o[z].append(d)
    return o[0]+o[1],len(L)
def one(k):
    s=S[k];R={}
    for nm,(la,lo),ex in(('own',(s['lat'],s['lon']),None),('wrong',C.get(k) or (None,None),(s['lat'],s['lon']))):
        if la is None:continue
        o,n=pick(la,lo,ex);R[nm]={'at':(la,lo),'refs':o,'found':n}
    return k,R
if __name__=='__main__':
    p,n=int(sys.argv[1]),int(sys.argv[2]);O={}
    for k in K[p::n]:
        k,r=one(k);O[k]=r;print(k,{a:(b['found'],len(b['refs']),sum(6 if d.get('is_pano') else 1 for d in b['refs']),len({d['sequence'] for d in b['refs']})) for a,b in r.items()},flush=True);json.dump(O,open(f'/tmp/w/j/e1_{p}.json','w'))
