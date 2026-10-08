import numpy as np, sys, json
sys.path.insert(0,'.')
from pipeline.wyoming_island_poses import pix_to_dir
S=sys.argv[1]
F=["east","north","up","height","radius","base","class","conf","crown_east","crown_north","ndvi","nir_vis","returns"]
A=np.fromfile('site/public/_islands/wyoming/creek/trees.bin','<f4').reshape(-1,len(F)); T={f:A[:,i] for i,f in enumerate(F)}
print('trees.bin extent e',T['east'].min(),T['east'].max(),'n',T['north'].min(),T['north'].max())
P=json.load(open('site/src/islands/wyoming/data/poses.json'))
Z=np.load(S+'/surface.npz'); G=Z['ground']; V=Z['veg']; W0,E1,S0,N1=Z['box']; SURF=G+V
def hits(fid,e,n,c0,c1):
    f=[x for x in P['frames'] if x['id']==fid][0]
    x=[f['heading_deg'],f['pitch_deg'],f['roll_deg'],f['focal_px'],*f['principal_point_px']]
    cols=np.arange(c0,c1,8.0); az,_=pix_to_dir(x,cols,np.full_like(cols,x[5]))
    d=np.concatenate([np.arange(6,100,0.5),np.geomspace(100,3000,600)])
    sa,ca=np.sin(np.radians(az)),np.cos(np.radians(az))
    eye=G[int(N1-n),int(e-W0)]+2.4
    PE=e+d[None,:]*sa[:,None]; PN=n+d[None,:]*ca[:,None]
    h=SURF[np.clip((N1-PN).astype(int),0,G.shape[0]-1),np.clip((PE-W0).astype(int),0,G.shape[1]-1)]
    k=np.degrees(np.arctan((h-eye)/d[None,:])).argmax(1)
    he,hn=PE[np.arange(len(cols)),k],PN[np.arange(len(cols)),k]
    ids=set()
    for a,b in zip(he,hn):
        dd=np.hypot(T['crown_east']-a,T['crown_north']-b); j=dd.argmin()
        if dd[j]<T['radius'][j]+1.5: ids.add(j)
    ids=np.array(sorted(ids))
    return ids
L={}
for nm,(fid,e,n,c0,c1) in {'007 conifer forest (left)':('wyoming-20250811-007',1548,-660,0,950),'007 cottonwood row (right)':('wyoming-20250811-007',1548,-660,1050,2200),'008 cottonwoods (all)':('wyoming-20250811-008',1384,-600,0,2200),'010 clump':('wyoming-20250811-010',992,-480,1120,1480)}.items():
    ids=hits(fid,e,n,c0,c1); L[nm]=ids
    if len(ids)==0: print(nm,'none'); continue
    c=T['class'][ids].astype(int)
    print(nm,len(ids),'classes c/d/w/s',np.bincount(c,minlength=4),'h med %.1f r med %.2f ndvi %.3f nv %.2f'%(np.median(T['height'][ids]),np.median(T['radius'][ids]),np.median(T['ndvi'][ids]),np.median(T['nir_vis'][ids])))
np.save(S+'/labels.npy',{k:v for k,v in L.items()},allow_pickle=True)
