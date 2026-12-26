import numpy as np,cv2
def dirs(pano,az0,D):
    """sample an equirect picture whose middle looks to az0; D: unit rays (east, north, up)"""
    h,w=pano.shape[:2]; az=np.degrees(np.arctan2(D[...,0],D[...,1])); el=np.degrees(np.arcsin(np.clip(D[...,2],-1,1)))
    x=((az-az0+180)%360)/360*w-.5; y=(90-el)/180*h-.5
    return cv2.remap(pano,x.astype(np.float32),y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)
def persp(pano,az0,yaw,pitch,roll,hfov,w,h):
    f=w/2/np.tan(np.radians(hfov)/2); u,v=np.meshgrid(np.arange(w)+.5-w/2,np.arange(h)+.5-h/2); X,Y,Z=u/f,-v/f,np.ones_like(u)
    r=np.radians(roll); X,Y=X*np.cos(r)-Y*np.sin(r),X*np.sin(r)+Y*np.cos(r)
    p=np.radians(pitch); Y,Z=Y*np.cos(p)+Z*np.sin(p),-Y*np.sin(p)+Z*np.cos(p)
    a=np.radians(yaw); E,N=X*np.cos(a)+Z*np.sin(a),-X*np.sin(a)+Z*np.cos(a); D=np.stack([E,N,Y],-1); D/=np.linalg.norm(D,axis=-1,keepdims=True)
    return dirs(pano,az0,D)
