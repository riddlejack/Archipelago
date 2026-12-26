import json,glob,torch,open_clip,numpy as np
from PIL import Image,ImageOps
torch.set_num_threads(3)
import sys; E=sys.argv[1]; Q=[]   # the folder with the open test photos, with a slash at the end
t=json.load(open(E+'open-by-kind/truth.json')); Q+=[(E+f'open-by-kind/{k}.jpg',v['kind'],v['lat'],v['lon'],'kind') for k,v in t.items()]
Q+=[(E+'open/'+x['photo'],x['kind'],x['lat'],x['lon'],x['set']) for x in json.load(open(E+'open/open.json'))]
m,_,pre=open_clip.create_model_and_transforms('ViT-SO400M-16-SigLIP2-256',pretrained='webli',precision='bf16'); del m.text; m=m.eval()
im=[ImageOps.exif_transpose(Image.open(q[0])).convert('RGB') for q in Q]; out=[]
with torch.inference_mode():
    for p in im: 
        # whole, and the middle
        w,h=p.size; s=min(w,h); c=p.crop(((w-s)//2,(h-s)//2,(w+s)//2,(h+s)//2)); x=torch.stack([pre(p),pre(c)]); out.append(torch.nn.functional.normalize(m.encode_image(x.bfloat16()).float(),dim=-1))
torch.save((Q,torch.stack(out)),'geo_q.pt'); print(len(Q),torch.stack(out).shape)
