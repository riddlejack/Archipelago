# fetches the pictures and the map's tiles of a list
import sys,pandas as pd,numpy as np
from concurrent.futures import ThreadPoolExecutor,ProcessPoolExecutor
from pictures import get
import ov
def need(d,R=300):
    s=set()
    for la,lo in zip(d.lat,d.lon):
        dx=R/111195/np.cos(np.radians(la)); dy=R/111195
        for a in (-1,1):
            for b in (-1,1):
                y=la+b*dy; x=lo+a*dx; s.add((int((x+180)/360*2**14),int((0.5-np.log(np.tan(np.pi/4+np.radians(y)/2))/(2*np.pi))*2**14)))
    return sorted(s)
def one(t):
    try: ov.tile(*t); return 1
    except Exception as e: return 0
if __name__=='__main__':
    d=pd.read_parquet(sys.argv[1]); what=sys.argv[2]
    if what=='map':
        n=need(d); print(len(n),'tiles',flush=True)
        with ProcessPoolExecutor(int(sys.argv[3])) as p: print(sum(p.map(one,n,chunksize=4)))
    else:
        with ThreadPoolExecutor(int(sys.argv[3])) as p: print(sum(p.map(get,d.id)))
