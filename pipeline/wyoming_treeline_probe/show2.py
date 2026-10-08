import numpy as np, sys, json
sys.path.insert(0,'.')
from PIL import Image, ImageDraw
from pipeline.wyoming_island_poses import pix_to_dir, dir_to_pix
S,fid=sys.argv[1],sys.argv[2]; e,n=map(float,sys.argv[3].split(',')); c0,c1=map(int,sys.argv[4].split(','))
P=json.load(open('site/src/islands/wyoming/data/poses.json'))
f=[x for x in P['frames'] if x['id']==fid][0]
x=[f['heading_deg'],f['pitch_deg'],f['roll_deg'],f['focal_px'],*f['principal_point_px']]; eh=f.get('eye_height_m',2.4)
Z=np.load(S+'/surface.npz'); G=Z['ground']; V=Z['veg']; W0,E1,S0,N1=Z['box']; SURF=G+V
cols=np.arange(0,2200,4.0); az,_=pix_to_dir(x,cols,np.full_like(cols,x[5]))
d=np.concatenate([np.arange(6,100,0.5),np.geomspace(100,3000,600)])
sa,ca=np.sin(np.radians(az)),np.cos(np.radians(az)); DX=d[None,:]*sa[:,None]; DY=d[None,:]*ca[:,None]; curv=(d**2)/(2*6371000)*0.87
eye=G[int(N1-n),int(e-W0)]+eh
jj=(e+DX-W0).astype(int); ii=(N1-(n+DY)).astype(int)
h=SURF[np.clip(ii,0,G.shape[0]-1),np.clip(jj,0,G.shape[1]-1)]
ang=np.degrees(np.arctan((h-eye-curv[None,:])/d[None,:])); a=ang.max(1); dist=d[ang.argmax(1)]
u,v,_=dir_to_pix(x,az,a)
im=Image.open(f'site/public/photos/{fid}/2200.webp').convert('RGB'); dr=ImageDraw.Draw(im)
pc,pt=np.load(f'{S}/top_{fid}.npy')
for c,t in zip(pc,pt):
    if np.isfinite(t): dr.rectangle([c-3,t-3,c+3,t+3],fill=(255,0,0))
dr.line(list(zip(cols,v)),fill=(0,255,255),width=4)
for c,vv,dd in list(zip(cols,v,dist))[::45]: dr.text((c,vv-28),f'{dd:.0f}m',fill=(0,255,255))
dr.text((20,c0+10),f'{fid} at ({e:.0f},{n:.0f}): red his tree tops, cyan the 2022 lidar from there',fill=(255,255,255))
im.crop((0,c0,2200,c1)).resize((1100,(c1-c0)//2)).save(f'{S}/chk_{fid}.jpg',quality=82)
