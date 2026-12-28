# Pictures from as many places as possible: one or two in every square of about 1.9 km, whatever accuracy up to 4 m the list states
# python list_5_wide.py KEEPOUT.json ROWGROUPS   (wide.parquet, wide_rows/, wide_list.parquet)
import duckdb,time,os,sys,json,threading,numpy as np,pandas as pd,pyarrow.parquet as pq,pyarrow.compute as pc,fsspec
from concurrent.futures import ThreadPoolExecutor
U='https://api.panoramax.xyz/data/geoparquet/panoramax.parquet'; c=duckdb.connect(); c.execute("load httpfs; set enable_progress_bar=false; set threads=12"); os.makedirs('wide_rows',exist_ok=True); HELD={'0_49','-6_53','-7_53','-8_53','3_44','3_43'}
if not os.path.exists('wide.parquet'):
    c.execute(f"""copy (select file_row_number//122880 rg, instance.name inst, license, providers[1].name who, "pers:interior_orientation".camera_model cam,
     case when "quality:horizontal_accuracy" is null then 99 when "quality:horizontal_accuracy"<=0.1 then .1 when "quality:horizontal_accuracy"<=.5 then .5 when "quality:horizontal_accuracy"<=1 then 1 when "quality:horizontal_accuracy"<=2 then 2 when "quality:horizontal_accuracy"<=4 then 4 else 9 end acc,
     floor(bbox.xmin*40) x, floor(bbox.ymin*60) y, count(*) n from read_parquet('{U}', file_row_number=true) where "pers:interior_orientation".field_of_view=360 and "view:azimuth" is not null and year("datetime"::timestamp)<2026 group by all) to 'wide.parquet'""")
g=pd.read_parquet('wide.parquet'); g=g[g.acc<=4]; g['cell']=g.x.astype(int).astype(str)+'_'+g.y.astype(int).astype(str); fr=g.x.between(-5*40,8.5*40)&g.y.between(42*60,51.2*60)
g['w']=np.where(g.acc<=2,1.,np.where(fr,.25,1.)); best=g.groupby(['rg','cell']).w.max().reset_index(); have={}; pick=[]; by={k:list(zip(v.cell,v.w)) for k,v in best.groupby('rg')}      # row groups that add the most squares, one after another
for _ in range(int(sys.argv[2])):
    r,v=max(((r,sum(max(0,w-have.get(k,0)) for k,w in L)) for r,L in by.items()),key=lambda t:t[1]); pick.append(r)
    for k,w in by.pop(r): have[k]=max(w,have.get(k,0))
print(len(pick),'row groups',len(have),'squares, the last adds',v)
fs=fsspec.filesystem('https'); meta=pq.read_metadata(fs.open(U)); T=threading.local(); names=set(meta.schema.to_arrow_schema().names); print([n for n in names if 'pers' in n or 'quality' in n or 'azimuth' in n])
C=['id','bbox.xmin','bbox.ymin','view:azimuth','quality:horizontal_accuracy','collection','datetime','license','pers:interior_orientation.camera_model','pers:interior_orientation.field_of_view','providers.list.element.name','instance.name']+[n for n in ('pers:pitch','pers:roll') if n in names]
def one(r):
    o=f'wide_rows/{r}.parquet'
    if os.path.exists(o): return
    if not hasattr(T,'f'): T.f=pq.ParquetFile(fs.open(U,block_size=2**20,cache_type='readahead'),metadata=meta,pre_buffer=True)
    t=T.f.read_row_group(r,columns=C); t=t.filter(pc.fill_null(pc.less_equal(t['quality:horizontal_accuracy'],4),False)); pq.write_table(t,o)
t=time.time()
with ThreadPoolExecutor(12) as p: list(p.map(one,pick))
print('rows read',f'{time.time()-t:.0f}s')
pr=',"pers:pitch" pitch,"pers:roll" roll' if 'pers:pitch' in names else ''
d=c.execute(f"""select * from (select id, bbox.xmin lon, bbox.ymin lat, "view:azimuth" az, "quality:horizontal_accuracy" acc, collection, "datetime" dt, license, "pers:interior_orientation".camera_model cam, providers[1].name a1, instance.name inst {pr},
 row_number() over (partition by floor(bbox.xmin*40), floor(bbox.ymin*60), case when "quality:horizontal_accuracy"<=2 then 0 else 1 end order by hash(id)) k from 'wide_rows/*.parquet' where "pers:interior_orientation".field_of_view=360 and "view:azimuth" is not null and year("datetime"::timestamp)<2026) where k<=6""").df()
out=np.array(json.load(open(sys.argv[1]))); ok=np.ones(len(d),bool)
for la,lo in out: ok&=np.hypot((d.lat-la)*111195,(d.lon-lo)*111195*np.cos(np.radians(la)))>2200
ok&=~((d.lat.between(47.8,48.76)&d.lon.between(-4.8,-3.4))|(d.lat.between(44,45.2)&d.lon.between(5.8,7.7)))                      # test areas of the exact-angle work
ok&=~(d.lon.round(0).astype(int).astype(str)+'_'+d.lat.round(0).astype(int).astype(str)).isin(HELD); d=d[ok]
d['tx']=((d.lon+180)/360*2**14).astype(int); d['ty']=((0.5-np.log(np.tan(np.pi/4+np.radians(d.lat)/2))/(2*np.pi))*2**14).astype(int)
d.to_parquet('wide_list.parquet'); print(len(d),'pictures'); print(d.groupby([pd.cut(d.acc,[-1,.1,.5,1,2,4])]).agg(n=('id','size'),k1=('k',lambda s:(s==1).sum()))); print(d[d.k==1].groupby(['inst','a1','cam']).size().sort_values(ascending=False).head(40))
