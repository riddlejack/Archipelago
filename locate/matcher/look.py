# draws the map as seen from each picture's spot under the picture itself: python look.py LIST HOWMANY SEED [flat]
import pandas as pd,numpy as np,cv2,sys,os,world as W
C=np.array([[235,200,160],[60,60,200],[90,120,230],[40,160,200],[40,130,40],[120,200,120],[90,90,90],[150,150,170],[200,120,40],[190,200,205],[150,110,110]],np.uint8)
def draw(K):
    """one place's kinds, stretched to the strip's 1792 by 392 pixels"""
    el=50.625-(np.arange(392)+.5)*78.75/392; e=np.clip(np.searchsorted(W.EL,el)-1,0,W.E-1); return C[K[(np.arange(1792)+.5).astype(int)*512//1792][:,e]].transpose(1,0,2)
if __name__=='__main__':
    b=pd.read_parquet(sys.argv[1]); b=b[[os.path.exists(f'st/{i}.jpg') and os.path.exists(f'wd/{i}.z') for i in b.id]].sample(int(sys.argv[2]),random_state=int(sys.argv[3])); T=[]
    for r in b.itertuples():
        w=W.load(f'wd/{r.id}.z'); w=W.flat(w) if len(sys.argv)>4 else w; S,g,_,G,ri=w; K,D,X=W.seen(np.zeros((1,2),np.float32),2.2,S,g,G,ri,250.); st=cv2.imread(f'st/{r.id}.jpg'); k=draw(K[0])
        e=(cv2.Canny(k,20,40)>0)[...,None]; st=np.where(e,np.uint8([0,0,255]),st); cv2.putText(st,f'{r.a1} {r.lat:.4f} {r.lon:.4f}',(5,20),0,.6,(0,0,255),2); T+=[st,k]
    cv2.imwrite('look.jpg',np.vstack(T))
