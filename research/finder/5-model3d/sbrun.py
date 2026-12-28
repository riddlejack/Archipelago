# python sbrun.py PART OF own|wrong
import sys;sys.path[:0]=['/tmp/w/sb','/tmp/w/ly','/tmp/w/eg']
from g3d import *
import run as R0,shutil,subprocess,gc
class SM(m3d.Model):
    def __init__(s,d,la,lo):
        L=json.load(open(d+'/leaves.json'));o=ecef(la,lo);a,b=math.radians(la),math.radians(lo);E=np.array([[-math.sin(b),math.cos(b),0],[-math.sin(a)*math.cos(b),-math.sin(a)*math.sin(b),math.cos(a)],[math.cos(a)*math.cos(b),math.cos(a)*math.sin(b),math.sin(a)]]);s.v,s.t,s.i,s.tx,s.im=[],[],[],[],[];n=0;Y=np.array([[1,0,0],[0,0,-1],[0,1,0.]])
        for k,(u,T) in enumerate(L):
            f=f'{d}/{k}.b3dm'
            if not os.path.exists(f):continue
            r=open(f,'rb').read();h=struct.unpack('<4sIIIIII',r[:28]);c=np.array(json.loads(r[28:28+h[3]] or b'{}').get('RTC_CENTER',[0,0,0]),float);g=r[28+sum(h[3:]):];cl=struct.unpack('<I',g[12:16])[0];x=json.loads(g[20:20+cl]);D=g[28+cl:]
            def bv(q):q=x['bufferViews'][q];return D[q.get('byteOffset',0):q.get('byteOffset',0)+q['byteLength']]
            def acc(a):a=x['accessors'][a];w={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']];return np.frombuffer(bv(a['bufferView']),{5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']],a['count']*w,a.get('byteOffset',0)).reshape(-1,w)
            assert not any('matrix' in q or 'translation' in q or 'rotation' in q for q in x['nodes'])
            for m in x['meshes']:
                for p in m['primitives']:
                    v=acc(p['attributes']['POSITION']).astype(float)@Y.T+c;v=(np.c_[v,np.ones(len(v))]@np.array(T).T)[:,:3];v=(v-o)@E.T;uv=acc(p['attributes']['TEXCOORD_0']).copy() if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(v),2),'f4');uv[:,1]=1-uv[:,1];fi=np.int32(acc(p['indices']).reshape(-1,3))+n;n+=len(v);bt=x['materials'][p['material']].get('pbrMetallicRoughness',{}).get('baseColorTexture') if 'material' in p and 'materials' in x else None;src=x['textures'][bt['index']]['source'] if bt and 'textures' in x else None
                    s.v.append(np.float32(v));s.t.append(np.float32(uv));s.i.append(np.c_[fi,fi]);s.tx.append(np.full(len(fi),len(s.im),np.int32));s.im.append(np.full((8,8,3),128,np.uint8) if src is None else np.asarray(Image.open(io.BytesIO(bv(x['images'][src]['bufferView']))).convert('RGB')))
        s.v,s.t,s.i,s.tx=map(np.concatenate,(s.v,s.t,s.i,s.tx));s.sc=rs.EmbreeScene();s.g=TriangleMesh(s.sc,s.v,s.i[:,:3].copy())
URL='https://s3.eu-west-2.wasabisys.com/ems-sgct-photomaillage/ODACIT/EMS_PM2022/tileset.json'
if __name__=='__main__':
    torch.set_num_threads(1);cv2.setNumThreads(1);PT,OF,W=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3];D=json.load(open('/tmp/w/sb/sb.json'));S=json.load(open('/tmp/w/sb/starts.json'));fo=f'/tmp/w/sb/r_{W}_{PT}.json';out=json.load(open(fo)) if os.path.exists(fo) else {}
    x=m3d.Match('xfeat');l=m3d.Match('loma');M=None
    for i in range(PT,len(D),OF):
        if str(i) in out:continue
        d=D[i];la,lo=S[f'{i:02d}-{W}'];o=f'/tmp/w/sb/tmp_{W}_{PT}';shutil.rmtree(o,ignore_errors=True);subprocess.run([sys.executable,'-I','/tmp/w/ly/get.py',URL,str(la),str(lo),'85',o],capture_output=True)
        M=None;gc.collect()
        try:M=SM(o,la,lo)
        except ValueError as e:print(i,'no model',repr(e)[:100],flush=True);out[str(i)]={'first':[],'nomodel':1};json.dump(out,open(fo,'w'));continue
        im=Image.open(f'/tmp/w/sb/im/{i:02d}.jpg').convert('RGB');w,h=im.size;c=d['camera_parameters'];m3d.F=c[0]*max(w,h)/w*960;m3d.PX=(480,480*h/w);m3d.DC=np.array([*(list(c[1:3])+[0,0])[:2],0,0,0.]);Wd=600 if h>=w else 800;ph=np.asarray(im.resize((Wd,round(Wd*h/w/16)*16),Image.LANCZOS))
        t=time.time();r=R0.solve2(M,x,l,ph,np.zeros(2));tx,ty=d['computed_geometry']['coordinates'];T=np.array([(tx-lo)*111320*math.cos(math.radians(la)),(ty-la)*111200]);r['start']=float(np.linalg.norm(T))
        if 'c' in r:
            R=np.array(r['R']);r['err']=float(np.linalg.norm(np.array(r['c'])[:2]-T));r['yaw']=abs((math.degrees(math.atan2(R[2][0],R[2][1]))-d['computed_compass_angle']+180)%360-180)
            a,_=M.draw(R,np.array(r['c']),(ph.shape[1],ph.shape[0]));Image.fromarray(np.hstack([ph,a])).save(f'/tmp/w/sb/v_{W}_{i:02d}.jpg')
        out[str(i)]=r;print(i,'start',round(r['start'],1),'first',r['first'][:3],*(('inl',r['inl'],'move',round(r['move'],2),'half',[round(v,2) for v in r['half']],'ERR',round(r['err'],2),'yaw',round(r['yaw'],1)) if 'err' in r else ()),round(time.time()-t),'s',flush=True);json.dump(out,open(fo,'w'));shutil.rmtree(o,ignore_errors=True)
