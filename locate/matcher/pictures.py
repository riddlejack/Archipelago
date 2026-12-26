import sys,os,subprocess,pandas as pd
from concurrent.futures import ThreadPoolExecutor
def get(i,out='pano'):
    o=f'{out}/{i}.jpg'
    if os.path.exists(o) and os.path.getsize(o)>20000: return True
    subprocess.run(['curl','-sfL','-m','60','--retry','2','-A','open-dataset-builder/0.1','-o',o,f'https://api.panoramax.xyz/api/pictures/{i}/sd.jpg']); return os.path.exists(o)
if __name__=='__main__':
    d=pd.read_parquet('thin.parquet'); s=d.groupby(['inst','a1'],group_keys=False).sample(1,random_state=3).head(24)
    import time; t=time.time()
    with ThreadPoolExecutor(6) as p: print(sum(p.map(get,s.id)),time.time()-t)
    s.to_parquet('s0.parquet')
