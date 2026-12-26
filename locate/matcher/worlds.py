import sys,os,pickle,time,pandas as pd,world as W
sh,ns,lst=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]; d=pd.read_parquet(lst); n=0
def ready(la,lo):
    u,v=W.merc(la,lo); m=40075016.686*W.np.cos(W.np.radians(la))/2**14; r=(W.R+40)/m
    return all(os.path.exists(f'ov/14_{x}_{y}.pkl') for x in range(int(u-r),int(u+r)+1) for y in range(int(v-r),int(v+r)+1))
for wait in range(200):
    left=0
    for i,r in enumerate(d.itertuples()):
        if i%ns!=sh or os.path.exists(f'wd/{r.id}.pkl'): continue
        if not ready(r.lat,r.lon): left+=1; continue
        w=W.world(r.lat,r.lon); pickle.dump(w,open(f'wd/{r.id}.t','wb'),4); os.replace(f'wd/{r.id}.t',f'wd/{r.id}.pkl'); n+=1
    if not left: break
    time.sleep(20)
print(n,left)
