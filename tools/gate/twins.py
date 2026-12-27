"""twins.py SEED DIR [N]: real photos of one spot from two different days, in DIR/twins/, by lot. Judges get them among the drawings: what they find
wrong between two photos is what they would find wrong with anything. Look at the pairs once and delete those that don't show the same view."""
import json,math,os,random,sys,urllib.parse
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from draw import E,F,ROUND,get,good,photo,pool,pose

def pair(a):
    seed,t=a;la,lo=t[2],t[3];b=250/E;c=math.cos(math.radians(la))
    try:D=get('https://graph.mapillary.com/images?'+urllib.parse.urlencode(dict(fields=F,limit=900,bbox=f'{lo-b/c:.6f},{la-b:.6f},{lo+b/c:.6f},{la+b:.6f}')))['data']
    except Exception:return None
    G=[(x,pose(x),np.array(x['computed_geometry']['coordinates'])*[E*c,E]) for x in D if good(x,la,lo) and x['camera_type'] not in ROUND]
    # another day, within 5 m, looking the same way through much the same lens
    Q=[(x,y) for i,(x,p,u) in enumerate(G) for y,q,v in G[i+1:] if abs(x['captured_at']-y['captured_at'])>3*864e5 and np.hypot(*(u-v))<5 and abs((p['yaw']-q['yaw']+180)%360-180)<7 and abs(p['vfov']-q['vfov'])<14]
    return random.Random(f'{seed}/{t[0]}').choice(Q) if Q else None
if __name__=='__main__':
    seed,d=sys.argv[1:3];n=int(sys.argv[3]) if len(sys.argv)>3 else 12;P=pool('.cache/gate');L=random.Random(f'{seed}/twins').sample(P['town']+P['city']*6,18*n);os.makedirs(f'{d}/twins',exist_ok=True);got=0
    with ThreadPoolExecutor(10) as ex:
        for q in ex.map(pair,[(seed,t) for t in L]):
            if not q or got>=n:continue
            try:
                for k,x in zip('ab',q):photo(dict(id=f'w{got:02d}{k}',photo=dict(x,pano=False),pose=pose(x),at=x['computed_geometry']['coordinates'][::-1]),f'{d}/twins')
                got+=1
            except Exception as e:print('lost one:',str(e)[:80])
    print(got,'pairs')
