import numpy as np, sys, pickle
S=sys.argv[1]
T=pickle.load(open(S+'/crowns.pkl','rb'))
F=["east","north","up","height","radius","base","class","conf","crown_east","crown_north","ndvi","nir_vis","returns"]
A=np.fromfile('site/public/_islands/wyoming/creek/trees.bin','<f4').reshape(-1,len(F))
L=np.load(S+'/labels.npy',allow_pickle=True).item()
# map trees.bin rows (sorted) to crown table rows by position
from scipy.spatial import cKDTree
kd=cKDTree(np.c_[T['east'],T['north']])
def rows(ids): return kd.query(np.c_[A[ids,0],A[ids,1]])[1]
cot=np.unique(np.r_[rows(L['007 cottonwood row (right)']),rows(L['008 cottonwoods (all)'])])
e,n,h=T['east'],T['north'],T['height']
con=np.where((e<1150)&(n<-570)&(h>=4))[0]   # the conifer forest's edge (dark, conical in NAIP; 007's left)
tall=h>=4
hr=h/np.maximum(T['radius'],0.25)
feat={'nir':T['nir'],'vis':T['vis'],'nv':T['nir_vis'],'ndvi':T['ndvi'],'drop':T['drop'],'h/r':hr,'h':h,'r':T['radius'],'ret/area':T['returns']/np.maximum(T['area'],1)}
print('cottonwood labels',len(cot),' conifer labels',len(con))
for k,v in feat.items():
    print(f'{k:9s} cot med {np.median(v[cot]):7.3f} [{np.percentile(v[cot],10):7.3f},{np.percentile(v[cot],90):7.3f}]   con med {np.median(v[con]):7.3f} [{np.percentile(v[con],10):7.3f},{np.percentile(v[con],90):7.3f}]   all-tall med {np.median(v[tall]):7.3f}')
np.save(S+'/lab_idx.npy',{'cot':cot,'con':con},allow_pickle=True)
