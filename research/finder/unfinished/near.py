import json,sys;sys.path.insert(0,'/tmp/w/pc')
from concurrent.futures import ThreadPoolExecutor as P
from photocopy.geo import Frame
from photocopy.sources import overture
S={s['n']:s for s in json.load(open('/tmp/w/f/SEALED.json'))};K=list(json.load(open('/tmp/w/f/w/ranked.json')));idx=overture.index(log=lambda *a:None)
def one(k):
    s=S[int(k)];f=Frame(s['lat'],s['lon'])
    try:b=[x for x in overture.query('building',f,80,idx) if not x.props.get('is_underground')]
    except Exception as e:return k,repr(e)[:60]
    from shapely.geometry import Point
    d=sorted(x.geom.distance(Point(0,0)) for x in b);return k,[len(d),round(d[0]) if d else None,sum(1 for x in b if x.props.get('height') or x.props.get('num_floors'))]
with P(6) as p:R=dict(p.map(one,K))
json.dump(R,open('/tmp/w/cf/near.json','w'));print(R)
