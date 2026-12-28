# python lyrun.py PART OF own|wrong
import sys;sys.path[:0]=['/tmp/w/ly','/tmp/w/eg']
from g3d import *
import run as R0,shutil,subprocess,gc
torch.set_num_threads(1);PT,OF,W=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3];D=json.load(open('/tmp/w/ly/lyon.json'));S=json.load(open('/tmp/w/ly/starts.json'));fo=f'/tmp/w/ly/r_{W}_{PT}.json';out=json.load(open(fo)) if os.path.exists(fo) else {}
x=m3d.Match('xfeat');l=m3d.Match('loma');M=None
for i in range(PT,len(D),OF):
    if str(i) in out:continue
    d=D[i];la,lo=S[f'{i:02d}-{W}'];o=f'/tmp/w/ly/tmp_{W}_{PT}';shutil.rmtree(o,ignore_errors=True);subprocess.run([sys.executable,'-I','/tmp/w/ly/get.py','https://data.grandlyon.com/files/grandlyon/2023/mesh/tileset.json',str(la),str(lo),'85',o],capture_output=True)
    M=None;gc.collect()
    try:M=Model(o,la,lo)
    except Exception as e:print(i,'no model',repr(e)[:100],flush=True);out[str(i)]={'first':[],'nomodel':1};continue
    im=Image.open(f'/tmp/w/ly/im/{i:02d}.jpg').convert('RGB');w,h=im.size;c=d['camera_parameters'];m3d.F=c[0]*max(w,h)/w*960;m3d.PX=(480,480*h/w);m3d.DC=np.array([*(list(c[1:3])+[0,0])[:2],0,0,0.]);Wd=600 if h>=w else 800;ph=np.asarray(im.resize((Wd,round(Wd*h/w/16)*16),Image.LANCZOS))
    t=time.time();r=R0.solve2(M,x,l,ph,np.zeros(2));tx,ty=d['computed_geometry']['coordinates'];T=np.array([(tx-lo)*111320*math.cos(math.radians(la)),(ty-la)*111132]);r['start']=float(np.linalg.norm(T))
    if 'c' in r:
        R=np.array(r['R']);r['err']=float(np.linalg.norm(np.array(r['c'])[:2]-T));r['yaw']=abs((math.degrees(math.atan2(R[2][0],R[2][1]))-d['computed_compass_angle']+180)%360-180)
        a,_=M.draw(R,np.array(r['c']),(ph.shape[1],ph.shape[0]));Image.fromarray(np.hstack([ph,a])).save(f'/tmp/w/ly/v_{W}_{i:02d}.jpg')
    out[str(i)]=r;print(i,'start',round(r['start'],1),'first',r['first'][:3],*(('inl',r['inl'],'move',round(r['move'],2),'half',[round(v,2) for v in r['half']],'ERR',round(r['err'],2),'yaw',round(r['yaw'],1)) if 'err' in r else ()),round(time.time()-t),'s',flush=True);json.dump(out,open(fo,'w'));shutil.rmtree(o,ignore_errors=True)
