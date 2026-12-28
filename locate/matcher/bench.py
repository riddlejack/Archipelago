import pandas as pd,numpy as np,json,os,subprocess,time
from concurrent.futures import ThreadPoolExecutor
from pictures import get
d=pd.read_parquet('thin.parquet'); d['reg']=(d.lon.round(0)).astype(int).astype(str)+'_'+(d.lat.round(0)).astype(int).astype(str)
rng=np.random.default_rng(5); out=[]
for name,regs in {'caen':['0_49'],'ireland':['-6_53','-7_53','-8_53'],'beziers':['3_44','3_43']}.items():
    e=d[d.reg.isin(regs)]; tiles=e.groupby(['tx','ty']).size(); tiles=tiles[tiles>=25]
    for k in rng.choice(len(tiles),9,replace=False):
        tx,ty=tiles.index[k]; f=e[(e.tx==tx)&(e.ty==ty)]; c=f.sample(1,random_state=int(k)).iloc[0]
        m=np.hypot((f.lat-c.lat)*111195,(f.lon-c.lon)*111195*np.cos(np.radians(c.lat)))
        g=f[m<400].sample(min(6,(m<400).sum()),random_state=1).copy(); g['town']=name; g['cl']=f'{name}{k}'; g['clat']=c.lat; g['clon']=c.lon; out.append(g)
b=pd.concat(out).reset_index(drop=True)
with ThreadPoolExecutor(6) as p: ok=list(p.map(get,b.id))
b=b[ok].reset_index(drop=True); b.to_parquet('bench/b.parquet'); print(len(b),b.town.value_counts().to_dict())
def osm(r):
    o=f'osm/{r.cl}.osm'
    if os.path.exists(o): return
    dy=.55/111.2; dx=dy/np.cos(np.radians(r.clat))
    for t in range(3):
        q=subprocess.run(['curl','-sf','-m','60','-A','open-dataset-builder/0.1','-o',o,f'https://api.openstreetmap.org/api/0.6/map?bbox={r.clon-dx:.6f},{r.clat-dy:.6f},{r.clon+dx:.6f},{r.clat+dy:.6f}'])
        if q.returncode==0: return
        time.sleep(4)
    print('fail',r.cl)
with ThreadPoolExecutor(2) as p: list(p.map(osm,b.drop_duplicates('cl').itertuples()))
