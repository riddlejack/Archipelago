import pandas as pd,numpy as np,cv2,time,sys,world as W
from cut import dirs
C=np.array([[235,200,160],[60,60,200],[90,120,230],[40,160,200],[40,130,40],[120,200,120],[90,90,90],[150,150,170],[200,120,40],[190,200,205]],np.uint8)
def strip(pano,az0,start,w=448,h=392,up=50.625,k=1/4.978):
    az=start+(np.arange(w)+.5)*k; el=up-(np.arange(h)+.5)*78.75/h; H,V=pano.shape[1],pano.shape[0]
    x=((az-az0+180)%360)/360*H-.5; y=(90-el)/180*V-.5; X,Y=np.meshgrid(x,y)
    return cv2.remap(pano,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
if __name__=='__main__':
    b=pd.read_parquet(sys.argv[1]).sample(int(sys.argv[2]),random_state=int(sys.argv[3])); T=[]
    for r in b.itertuples():
        pano=cv2.imread(f'pano/{r.id}.jpg'); 
        if pano is None: continue
        t=time.time(); S,g,hs=W.world(r.lat,r.lon); t1=time.time(); P=np.zeros((50,2),np.float32); K,D,X=W.seen(P,2.2,S,g,250.); t2=time.time()
        st=strip(pano,r.az,0,1792,392); k=cv2.resize(C[K[0]].transpose(1,0,2)[::-1],(1792,392),interpolation=0)
        cv2.putText(st,f'{r.a1} {r.lat:.4f} {r.lon:.4f} segs{len(S)} {t1-t:.2f}s {(t2-t1)/50*1e3:.2f}ms',(5,20),0,.6,(0,0,255),2); T+=[cv2.resize(st,(1200,262)),cv2.resize(k,(1200,262),interpolation=0)]
    cv2.imwrite('look.jpg',np.vstack(T))
