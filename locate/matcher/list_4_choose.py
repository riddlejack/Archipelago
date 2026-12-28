import sys,json,pandas as pd,numpy as np   # argument: the list of places to stay away from, [[lat, lon], ...]
d=pd.read_parquet('thin.parquet'); d=d[pd.to_datetime(d.dt).dt.year<2026]; print('before 2026',len(d))
k=np.array(json.load(open(sys.argv[1])))
def far(la,lo,R=1500):
    ok=np.ones(len(la),bool)
    for a,b in k: ok&=np.hypot((la-a)*111195,(lo-b)*111195*np.cos(np.radians(la)))>R+700   # (its entries are rounded to 0.01 degrees)
    return ok
d=d[far(d.lat.values,d.lon.values)]; print('outside the circles',len(d))
d['reg']=(d.lon.round(0)).astype(int).astype(str)+'_'+(d.lat.round(0)).astype(int).astype(str)
held={'0_49','-6_53','-7_53','-8_53','3_44','3_43'}; d['held']=d.reg.isin(held); print(d.held.value_counts().to_dict())
d.to_parquet('clean.parquet')
t=d[~d.held]; t=t.sample(frac=1,random_state=2); t=t[t.groupby(['tx','ty']).cumcount()<32]
# tiles drawn evenly over the regions
g=t.groupby(['tx','ty']).agg(n=('id','size'),reg=('reg','first')).reset_index(); g=g[g.n>=12].sample(frac=1,random_state=4); g['r']=g.groupby('reg').cumcount(); g=g.sort_values('r').head(300)
t=t.merge(g[['tx','ty']],on=['tx','ty']); print(len(t),len(g)); print(t.reg.value_counts().to_dict()); t.to_parquet('train.parquet')
print(t.groupby('license').size().to_dict(), t.a1.nunique())
