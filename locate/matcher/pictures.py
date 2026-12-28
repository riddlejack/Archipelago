import os,requests,pandas as pd
from concurrent.futures import ThreadPoolExecutor
S=requests.Session(); S.headers['User-Agent']='open-dataset-builder/0.1'; S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=16,max_retries=1))       # not curl: a started program can wait for ever while worker processes are being started
def get(i,out='pano'):
    o=f'{out}/{i}.jpg'
    if os.path.exists(o): return True
    try: r=S.get(f'https://api.panoramax.xyz/api/pictures/{i}/sd.jpg',timeout=(8,25))
    except requests.RequestException: return False
    if r.status_code!=200 or r.content[-2:]!=b'\xff\xd9': return False     # refused, or cut off on the way
    open(o+'.part','wb').write(r.content); os.replace(o+'.part',o); return True
if __name__=='__main__':
    d=pd.read_parquet('thin.parquet'); s=d.groupby(['inst','a1'],group_keys=False).sample(1,random_state=3).head(24)
    import time; t=time.time()
    with ThreadPoolExecutor(6) as p: print(sum(p.map(get,s.id)),time.time()-t)
    s.to_parquet('s0.parquet')
