# reads the street gallery once, piece by piece, without keeping it
import torch,numpy as np,requests,sys,time,threading
from huggingface_hub import hf_hub_download
r='chiikabu-labs/chipoint-2'; Q,E=torch.load('geo_q.pt',weights_only=False); torch.set_num_threads(1)
s=torch.load(hf_hub_download(r,'weights/proj_head_so400m256.pt'),map_location='cpu',weights_only=True); f=torch.nn.functional
def head(x): return f.normalize(f.linear(f.gelu(f.linear(x,s['net.0.weight'],s['net.0.bias'])),s['net.3.weight'],s['net.3.bias']),dim=-1)
q=f.normalize(head(E).mean(1),dim=-1)   # whole and middle together
def scan(url,ll,K=400):
    x=requests.get(url,stream=True,timeout=60); x.raise_for_status(); buf=x.raw; h=buf.read(128); assert h[:6]==b'\x93NUMPY'; print(h[10:100]); row=1024; at=0; bs=torch.full((len(q),K),-9.); bi=torch.zeros((len(q),K),dtype=torch.long); t=time.time()
    while 1:
        b=buf.read(row*65536)
        if not b: break
        g=torch.from_numpy(np.frombuffer(b[:len(b)//row*row],np.float16).reshape(-1,512).astype(np.float32)); z=q@g.T; v,i=z.topk(min(K,z.shape[1]),1); a=torch.cat([bs,v],1); j=torch.cat([bi,i+at],1); o=a.topk(K,1).indices; bs,bi=a.gather(1,o),j.gather(1,o); at+=len(g)
    print(at,time.time()-t); return bs.numpy(),ll[bi.numpy()]
U=f'https://huggingface.co/{r}/resolve/main/'
if sys.argv[1]=='street':
    ll=np.load(hf_hub_download(r,'street_gallery/gallery_all_C_so400m256.npy')).astype(np.float64); v,p=scan(U+'street_gallery/proj_head_gallery_512_so400m256.npy',ll); np.savez('geo_street.npz',v=v,p=p)
else:
    k=sys.argv[2]; ll=np.load(hf_hub_download(r,f'photo_gallery/ll_{k}.npy')).astype(np.float64); print(ll.shape,ll[:2]); v,p=scan(U+f'photo_gallery/emb_{k}.npy',ll); np.savez(f'geo_photo{k}.npz',v=v,p=p)
