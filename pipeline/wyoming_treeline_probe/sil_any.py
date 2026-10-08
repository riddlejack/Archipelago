import numpy as np, sys, json
from PIL import Image
from scipy import ndimage as ndi
S=sys.argv[1]; fid=sys.argv[2]; r0,r1=map(int,sys.argv[3].split(',')); masks=[tuple(map(int,m.split('-'))) for m in sys.argv[4:]]
im=np.asarray(Image.open(f'site/public/photos/{fid}/2200.webp').convert('RGB')).astype(np.float32)
H,W,_=im.shape
R,G,B=im[...,0],im[...,1],im[...,2]
veg=ndi.uniform_filter((((G-B)>6)|((R+G+B)/3<95)).astype(np.float32),5)>0.6
cols=np.arange(4,W,8); top=np.full(len(cols),np.nan)
for i,c in enumerate(cols):
    v=veg[r0:r1,c]; k=np.argmax(v)
    if v[k]: top[i]=r0+k
for a,b in masks: top[(cols>=a)&(cols<=b)]=np.nan
np.save(f'{S}/top_{fid}.npy',np.stack([cols,top]))
out=im.astype(np.uint8).copy()
for c,t in zip(cols,top):
    if np.isfinite(t): out[int(t)-3:int(t)+3,c-3:c+3]=[255,0,0]
for a,b in masks: out[r0:r0+6,a:b]=[255,0,255]
Image.fromarray(out).resize((1100,int(H/2))).save(f'{S}/top_{fid}.jpg',quality=80)
print(fid,H,W)
