# sky.py NAME CC : each photo moved until its sky ends where the laser's does; by drive
import sys,pickle,json,numpy as np,collections
sys.path.insert(0,'/home/user/Archipelago')
from photocopy import evidence as E,passersby as P
from photocopy.geo import Frame
from concurrent.futures import ThreadPoolExecutor
n,cc=sys.argv[1:3];r=pickle.load(open(n+'.pkl','rb'));f=Frame(*r['at']);h=r['half']+60;g=E.Grid(h,int(2*h/.6));s=E._scan(f,cc,g);print(s[0])
top,gr=s[1].surface,s[1].ground;np.savez_compressed(n+'.laser.npz',top=top.astype(np.float32),ground=gr.astype(np.float32),half=h,name=s[0]);top=np.where(np.isfinite(top),top,gr);A=P.Around(top,gr,g)
def one(d):
    d={**d,'round':d['camera_type'] in('spherical','equirectangular')};d['R']=P._turn(d['computed_rotation'])
    if not d['round'] and not d.get('camera_parameters'): return None
    im=P._open(d)
    if im is None: return None
    l,ok=P.skyline(im,d);q=P.fitted(d,l,ok,A,reach=12)
    return q and (*q,int(ok.sum()),d['x'],d['z'])
out={}
rng=np.random.default_rng(1)
for c in sorted(r['clouds'],key=lambda c:-len(c['photos']))[:14]:
    k=[i for i in c['photos'] if i in r['photos']]
    if len(k)<6: continue
    if min(np.hypot(r['photos'][i]['x'],r['photos'][i]['z']) for i in k)>r['half']: continue
    k=[k[i] for i in np.linspace(0,len(k)-1,min(len(k),16 if r['photos'][k[0]]['camera_type']!='perspective' else 24)).astype(int)]
    with ThreadPoolExecutor(4) as p: q=[v for v in p.map(lambda i:one(r['photos'][i]),k) if v]
    good=[v for v in q if v[5]>=45 and v[3]<3.5]
    if len(good)>=3:
        a=np.array(good);m=np.median(a[:,:2],0);print(c['id'][-5:],len(q),len(good),'shift',m.round(2),'spread',np.median(np.hypot(*(a[:,:2]-m).T)).round(2),'turn',np.median(a[:,2]).round(1),'left',np.median(a[:,3]).round(2),flush=True);out[c['id']]=a.tolist()
json.dump(out,open(n+'.sky.json','w'))
