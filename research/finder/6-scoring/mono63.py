import sys,os,json,math,numpy as np
A,B=int(sys.argv[1]),int(sys.argv[2]);os.chdir('/tmp/w/h');sys.path.insert(0,'.');sys.argv=['x','lg'];import geo,cv2,poselib
src=open('/tmp/w/l/mono.py').read();i=src.index('so=ort');j=src.index('out={}\nK=');import onnxruntime as ort;from PIL import Image;exec(src[i:j])
mp=json.load(open('w/pairmap.json'));M=geo.o;R={};
for n in(0,1,2):R.update(json.load(open(f'w/ba_{n}.json')))
out={}
for j in range(A,len(M),B):
    r=R.get(str(j),{})
    if 'loma' not in r or 'romav2' not in r:continue
    _,q,refs=M[j];refs=[refs[i] for i in np.random.default_rng(j).permutation(len(refs))[:60]];D={d['id']:d for d in refs};o0=q['computed_geometry']['coordinates'];a0=geo.size(q['id']);qp=geo.enu(q,o0)[:2];L=[]
    for i,x in mp.items():
        if x[0]=='m%d'%j:
            z=np.load(f'cl/matches/loma/{i}.npz');v=int(z['agreeing'])
            if v>=40:L.append((v,i,x[1],z))
    L.sort(key=lambda t:-t[0]);UA=[];XA=[];per=[]
    for v,i,id_,z in L[:12]:
        d=D[id_];sz=geo.size(id_);Rr=cv2.Rodrigues(np.array(d['computed_rotation'],float))[0];c=geo.enu(d,o0);os.makedirs('dep63',exist_ok=True)
        os.path.exists(f'pkm/{i}.jpg') or (os.makedirs('pkm',exist_ok=True),os.symlink(os.path.abspath(f'w/mt/{id_}.jpg'),f'pkm/{i}.jpg'))
        Z=depth(i,'pkm',d['camera_parameters'][0]*max(sz)/sz[0]);b=z['b']/32.;w=geo.norm(b,sz,d);ii=np.clip((b[:,1]/sz[1]*Z.shape[0]).astype(int),0,Z.shape[0]-1);jj=np.clip((b[:,0]/sz[0]*Z.shape[1]).astype(int),0,Z.shape[1]-1);dz=Z[ii,jj].astype(float);ok=(dz>1)&(dz<150)
        if ok.sum()<20:continue
        UA.append((z['a']/32.).astype(float)[ok]);XA.append((np.c_[w,np.ones(len(w))]*dz[:,None])[ok]@Rr+c)
    if not UA:continue
    s=pose(np.concatenate(UA),np.concatenate(XA),a0);xy=s[2][:2];l=r['loma'];g=r['romav2']
    out[j]={'err':float(np.linalg.norm(xy-qp)),'to':math.dist(l['xy'][:2],xy),'apart':math.dist(l['xy'][:2],g['xy'][:2]),'inl':min(l['inl'],g['inl']),'e2':l['err'],'n':len(UA),'pi':s[0]}
    print(j,{k:round(v,1) for k,v in out[j].items()},flush=True);json.dump(out,open(f'/tmp/w/l/m63_{A}.json','w'))
print('ALLDONE')
