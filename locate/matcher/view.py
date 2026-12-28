# From a picture all round to what a phone photo of it would show, laid out by bearing and height above the horizon
import numpy as np,cv2
W,H,KP=448,392,1792/360; MEAN,STD=np.array([.485,.456,.406],np.float32),np.array([.229,.224,.225],np.float32)
def frame(rng,full=False):
    """which part of the strip a photo sees: a mask on the strip's pixels"""
    if full: hf,asp,pit,rol=90,1.,0.,0.
    else: hf=rng.uniform(50,88); asp=rng.choice([.75,1.333,.5625,1.778,1.5]); hf=min(hf,62) if asp<1 else hf; pit=np.clip(rng.normal(5,7),-12,25); rol=rng.normal(0,1.5)
    f=.5/np.tan(np.radians(hf)/2); az=np.radians((np.arange(W)+.5-W/2)/KP); el=np.radians(50.625-(np.arange(H)+.5)*78.75/H); a,e=np.meshgrid(az,el)
    X,Y,Z=np.sin(a)*np.cos(e),np.sin(e),np.cos(a)*np.cos(e); p=np.radians(pit); Y,Z=Y*np.cos(p)-Z*np.sin(p),Y*np.sin(p)+Z*np.cos(p)
    r=np.radians(rol); X,Y=X*np.cos(r)-Y*np.sin(r),X*np.sin(r)+Y*np.cos(r); Z=np.maximum(Z,1e-3)
    return (abs(X/Z*f)<.5)&(abs(Y/Z*f)<.5/asp)
def view(st,yaw,rng=None):
    """the 90 degrees round bearing `yaw`; with a random generator: a random photo's frame, wrong by a little in lens, tilt and roll, and other colors. -> picture (3,H,W), coverage (28,128)"""
    full=rng is None; k,de,ro=(1.,0.,0.) if full else (rng.uniform(.94,1.06),rng.normal(0,.8),np.radians(rng.normal(0,.7))); n=st.shape[1]; x0=(yaw*KP)%n
    st=np.concatenate([st[:,-400:],st,st[:,:400]],1); c,s=np.cos(ro)*k,np.sin(ro)*k; cx,cy=x0+400-.5,50.625*KP-.5+de*KP; ox,oy=W/2-.5,50.625*KP-.5
    q=cv2.warpAffine(st,np.array([[c,-s,cx-c*ox+s*oy],[s,c,cy-s*ox-c*oy]],np.float32),(W,H),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE)[...,::-1].astype(np.float32)/255
    m=frame(rng,full)
    if not full:
        if rng.random()<.25: q=cv2.GaussianBlur(q,(0,0),rng.uniform(.6,2))
        if rng.random()<.1: q=np.repeat(q.mean(-1,keepdims=True),3,-1)
        q=np.clip(((q-.5)*rng.uniform(.8,1.25)+.5)*rng.uniform(.75,1.25,3 if rng.random()<.4 else 1).astype(np.float32),1e-4,1)**np.float32(rng.uniform(.75,1.35))
        if rng.random()<.3: a,b=rng.integers(0,W-60),rng.integers(120,H-60); h,w=rng.integers(40,160),min(rng.integers(20,110),W-a); u=rng.integers(0,W-w+1); q[b:b+h,a:a+w]=cv2.GaussianBlur(q[b:b+h,u:u+w][:,::-1],(0,0),2)*np.float32(rng.uniform(.3,1.2,3)).clip(0,1) if rng.random()<.7 else np.float32(rng.random(3))    # somebody stands in the way
    q=np.where(m[...,None],(q-MEAN)/STD,0).astype(np.float32).transpose(2,0,1); return q,cv2.resize(m.astype(np.float32),(128,28),interpolation=cv2.INTER_AREA)
