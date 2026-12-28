import sys;from m3d import *;import onnxruntime as ort,gc
torch.set_num_threads(1);so=ort.SessionOptions();so.intra_op_num_threads=1
S=ort.InferenceSession('/tmp/w/h/w/megaloc.onnx',so,providers=['CPUExecutionProvider']);nm=S.get_inputs()[0].name
def desc(ims):
    x=np.stack([np.asarray(Image.fromarray(i).resize((322,322),Image.BICUBIC),dtype='f4')/255 for i in ims]);return S.run(None,{nm:((x-[.485,.456,.406])/[.229,.224,.225]).astype('f4').transpose(0,3,1,2)})[0]
if __name__=='__main__':
    G=np.load('grid.npy');K=pick(4,30);P=np.array([k[1] for k in K[::2]])-O
    print('odd photos: nearest spot',sorted(np.linalg.norm(G[None,:,:2]-P[:,None,:2],axis=2).min(1).round(1)),flush=True)
    part=int(sys.argv[1]);V=f'views{part}.npz';N=0;cell=np.floor((G[:,:2]-G[:,:2].min(0))/150).astype(int);D={};t=time.time()
    if os.path.exists(V):z=np.load(V);D={int(a):b for a,b in zip(z['i'],z['d'])}
    for c in np.unique(cell,axis=0)[part::4]:
        I=[i for i in np.flatnonzero((cell==c).all(1)) if i not in D]
        if not I:continue
        M=None;gc.collect();M=Model(G[I,:2].mean(0),190)
        for i in I:
            D[i]=np.concatenate([desc([M.draw(look(y,5),G[i],(360,480))[0]]) for y in range(0,360,30)]).astype('f2')
            if len(D)%10==0:print(len(D),round(time.time()-t),flush=True)
            if N and len(D)>=N:sys.exit()
        np.savez(V+'.t.npz',i=np.array(list(D)),d=np.stack(list(D.values())));os.replace(V+'.t.npz',V)
