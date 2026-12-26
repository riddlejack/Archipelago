# Makes a list's training material: the picture as a strip all round (0.2 degrees a pixel), and the world round it. Goes on where it stopped.
import sys,os,time,cv2,numpy as np,pandas as pd,world as W
from concurrent.futures import ThreadPoolExecutor,ProcessPoolExecutor
from pictures import get
KP=1792/360
def strip(pano,az0,start=0.,w=1792,h=392,up=50.625,k=1/KP):
    """the part of the panorama from compass bearing `start` rightward, from `up` degrees above the horizon down"""
    az=start+(np.arange(w)+.5)*k; el=up-(np.arange(h)+.5)*78.75/h; H,V=pano.shape[1],pano.shape[0]
    x=((az-az0+180)%360)/360*H-.5; y=(90-el)/180*V-.5; X,Y=np.meshgrid(x,y)
    return cv2.remap(pano,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
def pic(a):
    i,az=a; o=f'st/{i}.jpg'
    if os.path.exists(o): return 1
    if not get(i): return 0
    p=cv2.imread(f'pano/{i}.jpg')
    if p is None or p.shape[1]!=2*p.shape[0]: open(f'st/{i}.bad','w'); return 0
    cv2.imwrite(o+'.t.jpg',strip(p,az),[cv2.IMWRITE_JPEG_QUALITY,88]); os.replace(o+'.t.jpg',o); os.path.exists(f'pano/{i}.jpg') and os.remove(f'pano/{i}.jpg'); return 1
def place(a):
    i,la,lo=a; o=f'wd/{i}.z'
    if os.path.exists(o): return 1
    try: W.save(W.world(la,lo),o+'.t'); os.replace(o+'.t',o); return 1
    except Exception as e: print(i,repr(e)[:150],flush=True); return 0
if __name__=='__main__':
    d=pd.read_parquet(sys.argv[1]); np_,nw=int(sys.argv[2]),int(sys.argv[3]); t=time.time(); cv2.setNumThreads(1)
    for x in 'st wd pano ov hi'.split(): os.makedirs(x,exist_ok=True)
    with ThreadPoolExecutor(np_) as p,ProcessPoolExecutor(nw) as q:
        a=p.map(pic,list(zip(d.id,d.az))); B=[]
        for k in range(0,len(d),2048): e=d.iloc[k:k+2048]; e=e.sort_values(['tx','ty']) if 'tx' in d else e; B.append(q.map(place,list(zip(e.id,e.lat,e.lon)),chunksize=8))     # neighbours share tiles; in blocks, so that pictures and worlds arrive together
        print('worlds',sum(sum(b) for b in B),f'{time.time()-t:.0f}s',flush=True); print('pictures',sum(a),'of',len(d),f'{time.time()-t:.0f}s',flush=True)
