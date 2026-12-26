import pyarrow.parquet as pq, pyarrow.compute as pc, duckdb, os, time, sys
from concurrent.futures import ThreadPoolExecutor
import fsspec, threading
U='https://api.panoramax.xyz/data/geoparquet/panoramax.parquet'
c=duckdb.connect()
R=[r[0] for r in c.execute("select rg from 'g.parquet' group by rg having sum(a05) filter (pano)>300 order by sum(a05) filter (pano) desc").fetchall()]
print(len(R))
L=threading.local()
fs=fsspec.filesystem('https'); meta=pq.read_metadata(fs.open(U))
C=['id','bbox.xmin','bbox.ymin','view:azimuth','quality:horizontal_accuracy','collection','datetime','license','pers:interior_orientation.camera_model','pers:interior_orientation.field_of_view','providers.list.element.name','instance.name']
def one(r):
    o=f'rg/{r}.parquet'
    if os.path.exists(o): return
    if not hasattr(L,'f'): L.f=pq.ParquetFile(fs.open(U,block_size=2**20,cache_type='readahead'),metadata=meta,pre_buffer=True)
    t=L.f.read_row_group(r,columns=C)
    a=t['quality:horizontal_accuracy']; t=t.filter(pc.fill_null(pc.less_equal(a,0.5),False))
    pq.write_table(t,o)
t=time.time()
with ThreadPoolExecutor(12) as p: list(p.map(one,R[:180]))
print(time.time()-t)
