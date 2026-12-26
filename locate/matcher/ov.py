# Overture map tiles (z14) -> plain lists of outlines; cached per tile
import requests,gzip,os,pickle,threading,numpy as np
from pmtiles.tile import zxy_to_tileid,deserialize_header,deserialize_directory,find_tile,Compression
import mapbox_vector_tile as mvt
from concurrent.futures import ThreadPoolExecutor
B='https://overturemaps-extras-us-west-2.s3.amazonaws.com/tiles/2026-12-16.0/'
S=requests.Session(); S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=16,max_retries=3))
_d={}; _h={}; L=threading.Lock()
def rng(t,o,n):
    for _ in range(4):
        r=S.get(B+t+'.pmtiles',headers={'Range':f'bytes={o}-{o+n-1}'},timeout=60)
        if r.status_code==206: return r.content
    raise IOError(r.status_code)
def head(t):
    if t not in _h: _h[t]=deserialize_header(rng(t,0,127))
    return _h[t]
def direc(t,o,n):
    k=(t,o)
    if k not in _d:
        f=f'ov/dir_{t}_{o}'
        if not os.path.exists(f): b=rng(t,o,n); q=f'{f}.{os.getpid()}.{threading.get_ident()}'; open(q,'wb').write(b); os.replace(q,f)
        if len(_d)>30: _d.clear()
        v=_d[k]=deserialize_directory(open(f,'rb').read()); return v
    return _d.get(k) or direc(t,o,n)
def raw(t,z,x,y):
    h=head(t); i=zxy_to_tileid(z,x,y); o,n=h['root_offset'],h['root_length']
    for _ in range(4):
        e=find_tile(direc(t,o,n),i)
        if e is None: return None
        if e.run_length: 
            b=rng(t,h['tile_data_offset']+e.offset,e.length); return gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b
        o,n=h['leaf_directory_offset']+e.offset,e.length
KEEP={'buildings':{'building','building_part'},'transportation':{'segment'},'base':{'water','land_use','land','land_cover','infrastructure'}}
P=('height','num_floors','min_height','min_floor','has_parts','subtype','class','is_underground','level','roof_shape','width_rules','subclass')
POOL=ThreadPoolExecutor(6)
def tile(x,y,z=14):
    f=f'ov/{z}_{x}_{y}.pkl'
    if os.path.exists(f): return pickle.load(open(f,'rb'))
    out={}; many=POOL.map(lambda t:raw(t,z-max(0,z-head(t)['max_zoom']),x>>max(0,z-head(t)['max_zoom']),y>>max(0,z-head(t)['max_zoom'])),KEEP)
    for (t,keep),r in zip(KEEP.items(),many):
        d=max(0,z-head(t)['max_zoom']); k0=2**d; ox,oy=x-((x>>d)<<d),y-((y>>d)<<d)
        if r is None: continue
        for n,l in mvt.decode(r,default_options={'y_coord_down':True}).items():
            if n not in keep: continue
            e=l['extent']; L=[]
            for q in l['features']:
                g=q['geometry']; p={k:v for k,v in q['properties'].items() if k in P}
                c=g['coordinates']; ty=g['type']
                parts=[c] if ty=='Polygon' else c if ty=='MultiPolygon' else [[c]] if ty=='LineString' else [[k] for k in c] if ty=='MultiLineString' else [[[c]]] if ty=='Point' else []
                for rs in parts:
                    L.append((ty.replace('Multi',''),[np.asarray(k,np.float32).reshape(-1,2)/e*k0-np.float32([ox,oy]) for k in rs],p))
            out[n]=L
    pickle.dump(out,open(f'{f}.{os.getpid()}.{threading.get_ident()}','wb')); os.replace(f'{f}.{os.getpid()}.{threading.get_ident()}',f); return out
if __name__=='__main__':
    import time; t=time.time(); a=tile(8206,5613); print(time.time()-t,{k:len(v) for k,v in a.items()})
    for k in a: print(k,a[k][:2] and [(q[0],[len(r) for r in q[1]],q[2]) for q in a[k][:4]])
    print(_h['base']['max_zoom'],_h['buildings']['max_zoom'],_h['transportation']['max_zoom'])
