#!/usr/bin/env python3
"""fix.py LAT LON [HALF=150] OUT.json : every solved Mapillary photo within HALF metres, and where the map says it stood.

Needs numpy, scipy, opencv, node, the Archipelago repo on PYTHONPATH (photocopy/geo.py) and graph.mapillary.com. A minute or less a spot, no picture is fetched.
OUT.json: {photo id: {lat, lon (as Mapillary has it), new_lat, new_lon, moved, turn, sure, why}}. `sure` false: leave the photo where Mapillary has it.
turn: degrees to add to the photo's compass angle. In the tests the recorded facing was right to 2 degrees in 92 to 98% and turning did not better it: keep the recorded one."""
import json,os,pickle,subprocess,sys,tempfile,numpy as np
H=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,H)
from get import gather
from lay import Map,lay,walls
from cmp import move
from photocopy.geo import Frame
def fix(lat,lon,half=150):
    r=gather(lat,lon,half);f=Frame(lat,lon);out={}
    with tempfile.TemporaryDirectory() as t:
        n=os.path.join(t,'a');subprocess.run(['node',H+'/map.mjs',n,str(lat),str(lon),str(half)],check=True,stdout=subprocess.DEVNULL);M=Map(n,half)
    def put(i,p=None,**k):
        d=r['photos'][i];la,lo=f.latlon(np.array([d['x']]),np.array([d['z']]));o=dict(lat=float(la[0]),lon=float(lo[0]),**{'sure':False,'why':'',**k})
        if p is not None: la,lo=f.latlon(np.array([p[0]]),np.array([p[1]]));o.update(new_lat=float(la[0]),new_lon=float(lo[0]),moved=float(np.hypot(p[0]-d['x'],p[1]-d['z'])))
        out[i]=o
    for i in r['photos']: put(i,why='no points kept with it')
    for c in r['clouds']:
        k=[i for i in c['photos'] if i in r['photos']];A=c['A'][:,:2]
        if len(k)<6 or np.hypot(*A.T).min()>half:
            for i in k: put(i,why='fewer than 6 photos')
            continue
        W,w=walls(c,half)
        if len(W)<150:
            for i in k: put(i,why='too few walls')
            continue
        mid=A.mean(0);m=lay(M,W,w,A);v=W-W.mean(0);u=np.linalg.svd(v,full_matrices=False)[2][0];q=v@u>np.median(v@u);h=[lay(M,W[s],w[s],A,turn=2) for s in(q,~q)]
        apart=float(np.max(np.hypot(*(move(h[0],mid,A)-move(h[1],mid,A)).T)));far=float(np.hypot(*np.median(move(m,mid,A),0)))
        no=[t for t,bad in(('walls off the map by %.1f m'%m['left'],m['left']>1),('another place fits nearly as well',m['second']-m['left']<.24 or m['flat']>1.2),('moved to the edge of the search',far>=11 or abs(m['turn'])>=4.5),('the halves of the street disagree by %.1f m'%apart,apart>2.5)) if bad]
        P=np.array([[r['photos'][i]['x'],r['photos'][i]['z']] for i in k]);P=P+move(m,mid,P)
        for i,p in zip(k,P): put(i,p,sure=not no,why='; '.join(no),turn=m['turn'],drive=c['id'])
    for o in out.values(): o['sure']=bool(o['sure'])
    return out
if __name__=='__main__':
    a=sys.argv[1:];o=fix(float(a[0]),float(a[1]),float(a[2]) if len(a)>3 else 150);json.dump(o,open(a[-1],'w'),indent=1)
    s=[q for q in o.values() if q['sure']];print(len(o),'photos,',len(s),'sure',('moved %.1f m, middle'%np.median([q['moved'] for q in s])) if s else '')
