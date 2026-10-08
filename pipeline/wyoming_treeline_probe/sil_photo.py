# The near silhouette in his 010: per column, the first row (from the sky down) that is vegetation (green over blue).
import numpy as np, json, sys
from PIL import Image
from scipy import ndimage as ndi
S=sys.argv[1]
im=np.asarray(Image.open('site/public/photos/wyoming-20250811-010/2200.webp').convert('RGB')).astype(np.float32)
H,W,_=im.shape
R,G,B=im[...,0],im[...,1],im[...,2]
veg=ndi.uniform_filter((((G-B)>6)|((R+G+B)/3<95)).astype(np.float32),5)>0.6
cols=np.arange(4,W,8)
top=np.full(len(cols),np.nan)
for i,c in enumerate(cols):
    v=veg[520:1000,c]
    k=np.argmax(v)
    if v[k]: top[i]=520+k
# masks: the far rider (white hat) and the near rider's hat and head
mask=((cols>=855)&(cols<=1030))|((cols>=1185)&(cols<=1500)&(top>612))|((cols>=1185)&(cols<=1640)&(top>612))
top[mask]=np.nan
np.save(S+'/photo_top.npy',np.stack([cols,top]))
out=im.copy().astype(np.uint8)
for c,t in zip(cols,top):
    if np.isfinite(t): out[int(t)-2:int(t)+2,c-3:c+3]=[255,0,0]
Image.fromarray(out[450:1000]).save(S+'/photo_top.jpg',quality=85)
print(np.nanmin(top),np.nanmax(top),np.isfinite(top).sum())
