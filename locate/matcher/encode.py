# cuts photo-like views out of the panoramas and keeps what the depth network's encoder says of them
import sys,numpy as np,pandas as pd,cv2,torch,time,os
from transformers import AutoModelForDepthEstimation
from look import strip
sh,ns,lst,out,per=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3],sys.argv[4],int(sys.argv[5]); torch.set_num_threads(1)
W,H=448,392; KP=4.978
def frame(rng,full=False):
    """which part of the strip a photo sees: a mask on the strip's pixels"""
    hf=rng.uniform(50,88); asp=rng.choice([.75,1.333,.5625,1.778,1.5]); hf=min(hf,62) if asp<1 else hf; pit=np.clip(rng.normal(5,7),-12,25); rol=rng.normal(0,1.5)
    if full: hf,asp,pit,rol=90,1.,0.,0.
    f=.5/np.tan(np.radians(hf)/2); az=np.radians((np.arange(W)+.5-W/2)/KP); el=np.radians(50.625-(np.arange(H)+.5)*78.75/H); a,e=np.meshgrid(az,el)
    X,Y,Z=np.sin(a)*np.cos(e),np.sin(e),np.cos(a)*np.cos(e); p=np.radians(pit); Y,Z=Y*np.cos(p)-Z*np.sin(p),Y*np.sin(p)+Z*np.cos(p)
    r=np.radians(rol); X,Y=X*np.cos(r)-Y*np.sin(r),X*np.sin(r)+Y*np.cos(r); Z=np.maximum(Z,1e-3)
    return (abs(X/Z*f)<.5)&(abs(Y/Z*f)<.5/asp)
if __name__=='__main__':
    d=pd.read_parquet(lst); N=len(d)*per; full='bench' in lst
    m=AutoModelForDepthEstimation.from_pretrained('depth-anything/Depth-Anything-V2-Small-hf').backbone.eval()
    T=np.lib.format.open_memmap(out+'.npy',mode='r+') ; M=np.lib.format.open_memmap(out+'_m.npy',mode='r+'); Y=np.lib.format.open_memmap(out+'_y.npy',mode='r+')
    mean,std=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32)
    # bench: the same directions as OrienterNet's cut-outs
    yb=np.random.default_rng(0).uniform(0,360,len(d))
    t=time.time(); done=0; ids=list(d.id); az=d.az.values
    for wait in range(400):
        left=0
        for i in range(sh,len(d),ns):
            if Y[i*per,3]: continue
            f=f'pano/{ids[i]}.jpg'
            pano=cv2.imread(f) if os.path.exists(f) and time.time()-os.path.getmtime(f)>5 else None
            if pano is None: left+=1; continue
            if pano.shape[1]!=2*pano.shape[0]: Y[i*per:i*per+per,3]=2; continue
            B=[]
            for j in range(per):
                rng=np.random.default_rng(1000*i+j); yaw=yb[i] if full else rng.uniform(0,360); k=1. if full else rng.uniform(.94,1.06); de=0. if full else rng.normal(0,.8)
                s=strip(pano,az[i],yaw-W/2*k/KP,W,H,50.625*1+de,k/KP)[...,::-1].astype(np.float32)/255; mk=frame(rng,full)
                if not full: s=np.clip(((s-.5)*rng.uniform(.75,1.25)+.5)*rng.uniform(.75,1.25,3 if rng.random()<.3 else 1),0,1)**rng.uniform(.8,1.25)
                B.append(((np.where(mk[...,None],s,mean)-mean)/std).transpose(2,0,1)); n=i*per+j; M[n]=cv2.resize(mk.astype(np.float32),(32,28),interpolation=cv2.INTER_AREA)*255; Y[n,:3]=yaw,k,de
            with torch.inference_mode(): o=m(torch.from_numpy(np.stack(B)).float(),output_hidden_states=True).hidden_states
            q=torch.cat([o[7][:,1:],o[12][:,1:]],-1).numpy()
            T[i*per:i*per+per]=q.astype(np.float16); Y[i*per:i*per+per,3]=1; done+=1
            if done%200==0: print(done,time.time()-t,flush=True)
        if not left or full: break
        time.sleep(20)
    print('done',done,left,time.time()-t)
