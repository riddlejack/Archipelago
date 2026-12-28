import torch; torch.jit.script=lambda f=None,*a,**k:f
import sys,torch,numpy as np,pandas as pd,cv2,time,json
sys.path.insert(0,sys.argv[3])   # a copy of facebookresearch/OrienterNet
from pathlib import Path
from maploc.osm.reader import OSMData
from maploc.osm.parser import Groups
from maploc.osm.data import MapData
from maploc.osm.tiling import MapIndex
from maploc.osm.raster import Canvas,render_raster_masks,render_raster_map
from maploc.utils.geo import BoundaryBox,Projection
from maploc.utils.wrappers import Camera
from maploc.models.orienternet import OrienterNet
from cut import persp
sh,ns=int(sys.argv[1]),int(sys.argv[2]); torch.set_num_threads(1)
c=torch.load('ck/on.ckpt',map_location='cpu',weights_only=False); cfg=c['hyper_parameters']; cfg.model.image_encoder.backbone.pretrained=False; cfg.model.num_rotations=128
m=OrienterNet(cfg.model).eval(); m.load_state_dict({k[6:]:v for k,v in c['state_dict'].items()},strict=True)
b=pd.read_parquet('bench/b.parquet'); H=72; R=[]; t0=time.time()
rng=np.random.default_rng(0); Y=rng.uniform(0,360,len(b)); O=rng.uniform(-24,24,(len(b),2))
for cl,g in b.groupby('cl'):
    if sorted(b.cl.unique()).index(cl)%ns!=sh: continue
    osm=OSMData.from_file(Path(f'osm/{cl}.osm')); r0=g.iloc[0]; proj=Projection(r0.clat,r0.clon)
    osm.add_xy_to_nodes(proj); idx=MapIndex(MapData.from_osm(osm))
    for i,r in g.iterrows():
        pano=cv2.imread(f'pano/{r.id}.jpg')[...,::-1]; img=persp(pano,r.az,Y[i],0,0,90,512,512).copy()
        xy=proj.project(np.array([r.lat,r.lon])); cen=xy+O[i]; bb=BoundaryBox(cen,cen)+H; cv=Canvas(bb,2)
        ras=render_raster_map(render_raster_masks(*idx.query(bb),cv))
        cam=Camera.from_dict(dict(model='SIMPLE_PINHOLE',width=512,height=512,params=[256.,256.5,256.5])).float()
        data=dict(image=torch.from_numpy(img).permute(2,0,1).float()[None]/255,map=torch.from_numpy(np.ascontiguousarray(ras)).long()[None],camera=cam[None],valid=torch.ones(1,512,512,dtype=torch.bool))
        with torch.inference_mode(): p=m(data)
        lp=p['log_probs'][0]; uv=cv.to_uv(xy.copy()); hh,ww=lp.shape[:2]
        gy,gx=np.mgrid[:hh,:ww]; dc=np.hypot(gx-ww/2+.5,gy-hh/2+.5)/2
        q=lp.clone(); q[torch.from_numpy(dc>44)]=-np.inf
        res=dict(i=int(i),town=r.town,nb=int((ras[0]==1).mean()*1000)/1000)
        k=int(q.flatten().argmax()); a=k%q.shape[2]; x=k//q.shape[2]%ww; y=k//q.shape[2]//ww
        e=float(np.hypot(x-uv[0],y-uv[1])/2); da=(a*360/q.shape[2]-Y[i]+180)%360-180; res.update(e=e,da=float(da),lp=float(q.max()))
        # with the bearing known to 10 degrees
        an=torch.arange(q.shape[2])*360/q.shape[2]; bad=((an-Y[i]+180)%360-180).abs()>10; q[...,bad]=-np.inf
        k=int(q.flatten().argmax()); a=k%q.shape[2]; x=k//q.shape[2]%ww; y=k//q.shape[2]//ww
        res.update(e10=float(np.hypot(x-uv[0],y-uv[1])/2),da10=float((a*360/q.shape[2]-Y[i]+180)%360-180)); R.append(res)
        if len(R)<3: print(res,time.time()-t0,flush=True)
json.dump(R,open(f'bench/on{sh}.json','w')); print(len(R),time.time()-t0)
