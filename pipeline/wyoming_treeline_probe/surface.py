# The vegetation-and-ground surface in the gate's frame at 1 m (up, metres), for the silhouette solve.
import numpy as np, sys, math
sys.path.insert(0,'.')
from pipeline import wyoming_survey as ws
from pipeline.wyoming_creek import up_of, survey_doc
from scipy import ndimage as ndi
from scipy.ndimage import map_coordinates
import rasterio
from rasterio.windows import Window
S=sys.argv[1]
W0,E1,S0,N1=-1500,2600,-1600,1200
e=np.arange(W0,E1,1.0)+0.5; n=np.arange(N1,S0,-1.0)-0.5
E,N=np.meshgrid(e,n)
dem=ws.Raster('dem-1m.tif')
h=np.empty(E.shape,np.float32)
for i in range(0,E.shape[0],400):
    h[i:i+400]=dem.sample(E[i:i+400].ravel(),N[i:i+400].ravel(),None,order=1)[0].reshape(-1,E.shape[1])
chm=ws.Raster('chm-0.5m.tif')
c,r=chm.to(E.ravel(),N.ravel(),h.ravel())
c0,r0=int(np.nanmin(c))-3,int(np.nanmin(r))-3
c1,r1=int(np.nanmax(c))+3,int(np.nanmax(r))+3
a=chm.ds.read(1,window=Window(c0,r0,c1-c0,r1-r0)).astype(np.float32)
a[a<-100]=0; a=np.maximum(a,0)
a=ndi.maximum_filter(a,size=2)
v=map_coordinates(a,[r-r0-0.5,c-c0-0.5],order=0,mode='constant',cval=0).reshape(E.shape)
d=survey_doc('dem-1m.tif')
up=up_of(h.astype(np.float64),E,N,d).astype(np.float32)
np.savez(S+'/surface.npz',ground=up,veg=v.astype(np.float32),box=np.array([W0,E1,S0,N1]))
print('ok',np.nanmin(up),np.nanmax(up),np.isnan(up).mean(),v.max())
