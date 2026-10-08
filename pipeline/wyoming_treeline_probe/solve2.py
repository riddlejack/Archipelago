import numpy as np, sys, json, time
sys.path.insert(0,'.')
from pipeline.wyoming_island_poses import pix_to_dir, dir_to_pix
S,fid=sys.argv[1],sys.argv[2]; mode=sys.argv[3]
P=json.load(open('site/src/islands/wyoming/data/poses.json'))
f=[x for x in P['frames'] if x['id']==fid][0]
x=[f['heading_deg'],f['pitch_deg'],f['roll_deg'],f['focal_px'],*f['principal_point_px']]
eh=f.get('eye_height_m',2.4)
cols,top=np.load(f'{S}/top_{fid}.npy'); ok=np.isfinite(top); cols,top=cols[ok][::2],top[ok][::2]
az,_=pix_to_dir(x,cols,top)
Z=np.load(S+'/surface.npz'); G=Z['ground']; V=Z['veg']; W0,E1,S0,N1=Z['box']; SURF=G+V
d=np.concatenate([np.arange(6,100,1.0),np.geomspace(100,3000,340)])
sa,ca=np.sin(np.radians(az)),np.cos(np.radians(az))
DX=d[None,:]*sa[:,None]; DY=d[None,:]*ca[:,None]; curv=(d**2)/(2*6371000)*0.87
def score(e,n):
    eye=G[int(N1-n),int(e-W0)]+eh
    jj=(e+DX-W0).astype(int); ii=(N1-(n+DY)).astype(int)
    okk=(ii>=0)&(ii<G.shape[0])&(jj>=0)&(jj<G.shape[1])
    h=np.where(okk,SURF[np.clip(ii,0,G.shape[0]-1),np.clip(jj,0,G.shape[1]-1)],-1e3)
    a=np.degrees(np.arctan((h-eye-curv[None,:])/d[None,:])).max(1)
    u,v,_=dir_to_pix(x,az,a); return v-top
if mode=='coarse': es=np.arange(0,2300,20); ns=np.arange(-1300,1000,20)
else:
    e0,n0=map(float,sys.argv[4].split(',')); es=np.arange(e0-60,e0+61,4); ns=np.arange(n0-60,n0+61,4)
M=np.full((len(ns),len(es)),np.nan)
for a_,n in enumerate(ns):
    for b_,e in enumerate(es):
        if not (W0+50<e<E1-50 and S0+50<n<N1-50) or V[int(N1-n),int(e-W0)]>1.5: continue
        M[a_,b_]=np.mean(np.minimum(np.abs(score(e,n)),40))
o=np.argsort(np.where(np.isfinite(M),M,1e9).ravel())[:6]
print(fid,mode,'cols',len(cols),' '.join(f'({es[k%len(es)]:.0f},{ns[k//len(es)]:.0f}):{M.ravel()[k]:.1f}' for k in o))
fg=f['from_gate']; print('  skyline best',fg['east_m'],fg['north_m'],'score there', round(float(np.mean(np.minimum(np.abs(score(fg['east_m'],fg['north_m'])),40))),1) if V[int(N1-fg['north_m']),int(fg['east_m']-W0)]<=1.5 else 'in a crown')
np.savez(f'{S}/solve_{fid}_{mode}.npz',M=M,es=es,ns=ns)
