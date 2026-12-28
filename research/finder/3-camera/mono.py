# camera from single street photos: lift each street photo's matched points with a metric depth model, then solve the camera from those
import sys,os,json,math,glob,numpy as np
d,PART,OF=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]);os.chdir(f'/tmp/w/{d}');sys.path.insert(0,'.');sys.argv=['x','0','1']
import p2,hol2,poselib,cv2,onnxruntime as ort
from PIL import Image
so=ort.SessionOptions();so.intra_op_num_threads=1;S=ort.InferenceSession('/tmp/w/m3d/model.onnx',so,providers=['CPUExecutionProvider'])
os.makedirs('dep',exist_ok=True)
def depth(n,pk,fw):
    fn=f'dep/{n}.npy'
    if os.path.exists(fn):return np.load(fn)
    im=Image.open(f'{pk}/{n}.jpg').convert('RGB');s=math.sqrt(616*812/(im.width*im.height));W,H=[max(14,round(x*s/28)*28) for x in im.size]
    z=S.run(['predicted_depth'],{'pixel_values':np.asarray(im.resize((W,H),Image.BICUBIC),dtype='f4').transpose(2,0,1)[None]})[0][0]*(fw*W/1000.);np.save(fn,z.astype('f2'));return z
def pose(U,X,a0,f0=None):
    b=None;W=max(a0)
    for f in np.geomspace(.45,5,31)*W if f0 is None else [f0*W]:
        ps,inf=poselib.estimate_absolute_pose(U,X,{'model':'SIMPLE_PINHOLE','width':a0[0],'height':a0[1],'params':[f,a0[0]/2,a0[1]/2]},{'max_reproj_error':8.0,'max_iterations':3000},{})
        if b is None or inf['num_inliers']>b[0]:b=(int(inf['num_inliers']),float(f/W),-ps.R.T@ps.t)
    return b
out={}
K=list(hol2.O)[PART::OF]
for k in K:
    p=hol2.km[int(k)];o0=hol2.O[k][0]['computed_geometry']['coordinates'];a0=Image.open(f'pk/{p}.jpg').size;L=[]
    for n,cl,pk,r,f in p2.refs(k):
        fn=f'{cl}/matches/loma/{n}.npz'
        if os.path.exists(fn) and r.get('computed_rotation'):
            v=int(np.load(fn)['agreeing'])
            if v>=40:L.append((v,n,cl,pk,r,f))
    L.sort(key=lambda t:-t[0]);L=L[:12];per=[];UA=[];XA=[]
    for v,n,cl,pk,r,f in L:
        z=np.load(f'{cl}/matches/loma/{n}.npz');sz=Image.open(f'{pk}/{n}.jpg').size;R,nf=hol2.cam_of(r,r['crop'],f,sz);c=hol2.geo.enu(r,o0)
        fw=f*sz[0]/sz[0] if r['crop'] is not None else r['camera_parameters'][0]*max(sz)/sz[0]
        D=depth(n,pk,fw);b=z['b']/32.;q=nf(b);i=np.clip((b[:,1]/sz[1]*D.shape[0]).astype(int),0,D.shape[0]-1);j=np.clip((b[:,0]/sz[0]*D.shape[1]).astype(int),0,D.shape[1]-1);dz=D[i,j].astype(float)
        ok=(dz>1)&(dz<150);X=(np.c_[q,np.ones(len(q))]*dz[:,None])[ok]@R+c;U=(z['a']/32.).astype(float)[ok]
        if len(U)<20:continue
        s=pose(U,X,a0);per.append((v,s[0],len(U),round(s[1],2),s[2][:2].round(1).tolist(),c[:2].round(1).tolist(),round(float(np.median(dz[ok])),1)));UA.append(U);XA.append(X)
    if not per:continue
    s=pose(np.concatenate(UA),np.concatenate(XA),a0);g=hol2.T[int(k)-1];xy=s[2][:2];tag=hol2.hv(*p2.ll(k,xy),g['lat'],g['lon'])
    ref=None
    for fn in glob.glob('w/p2_?.json'):
        j=json.load(open(fn))
        if k in j and 'apart' in j[k]:ref=j[k]
    P=np.array([x[4] for x in per]);w=[x for x in per if x[1]>=30];Q=np.array([x[4] for x in w]) if w else P
    out[k]={'pool':[s[0],s[1],xy.tolist()],'per':per}
    print(k,'refs',len(per),'pool inl',s[0],'/',sum(map(len,UA)),'f',round(s[1],2),'tag',round(tag),'| spread of single refs',round(float(np.median(np.linalg.norm(Q-np.median(Q,0),axis=1))),1),'pool-median',round(float(np.linalg.norm(xy-np.median(Q,0))),1),'depth',np.median([x[6] for x in per]),'|',('two-view answer apart %.1f, from pool %.1f, f %.2f'%(ref['apart'],math.dist(ref['loma']['xy'][:2],xy),ref['loma']['f'])) if ref else '',flush=True)
json.dump(out,open(f'w/mono_{PART}.json','w'))
