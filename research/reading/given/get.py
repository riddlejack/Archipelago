import json,sys;sys.path.insert(0,'/tmp/w/new')
from photocopy.geo import Frame
from photocopy.sources import overture
from shapely.geometry import mapping
from concurrent.futures import ThreadPoolExecutor
idx=overture.index(log=lambda *a:None)
def clean(v):
    try: json.dumps(v); return v
    except Exception: return str(v)
def one(i):
    c=Frame(*json.load(open(f'/tmp/w/rd/places/{i}/job.json'))['at']);out={}
    for t,r in (('building',260),('segment',260)):
        for go in range(3):
            try:L=overture.query(t,c,r,idx);break
            except Exception as e:err=e;L=None
        if L is None:return i,t,str(err)[:80]
        out[t]=[]
        for b in L:
            p=getattr(b,'props',None) or getattr(b,'tags',None) or {}
            out[t].append(dict(id=str(getattr(b,'id','')),geom=mapping(b.geom),props={k:clean(v) for k,v in p.items()}))
    json.dump(out,open(f'/tmp/w/rd/places/{i}/map.json','w'));return i,{k:len(v) for k,v in out.items()}
with ThreadPoolExecutor(3) as ex:
    for q in ex.map(one,sys.argv[1:]): print(*q,flush=True)
