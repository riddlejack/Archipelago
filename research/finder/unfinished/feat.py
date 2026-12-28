# python feat.py : depth, classes and line pieces per photo
import sys,json,math,os,numpy as np,cv2,torch,onnxruntime as ort,time
from PIL import Image
from transformers import SegformerForSemanticSegmentation as Sg
torch.set_num_threads(1);so=ort.SessionOptions();so.intra_op_num_threads=1;S=ort.InferenceSession('/tmp/w/m3d/model.onnx',so,providers=['CPUExecutionProvider'])
M=Sg.from_pretrained('/root/.cache/huggingface/hub/models--nvidia--segformer-b2-finetuned-cityscapes-1024-1024/snapshots/d633b2072669ca68d8f8e309de9b52bfdbf6bf72').eval()
Q=json.load(open(sys.argv[1]))         # {id:[file,f_over_long]}
for i,(fn,fl) in Q.items():
    o=f'/tmp/w/cf/{i}.npz'
    if os.path.exists(o):continue
    t=time.time();im=Image.open(fn).convert('RGB');im.thumbnail((1600,1600));W,H=im.size;s=math.sqrt(616*812/(W*H));w,h=[max(14,round(x*s/28)*28) for x in(W,H)];F=fl*max(W,H)
    z=S.run(['predicted_depth'],{'pixel_values':np.asarray(im.resize((w,h),Image.BICUBIC),dtype='f4').transpose(2,0,1)[None]})[0][0]*(F*w/W/1000.)
    a=(np.asarray(im.resize((1024,round(1024*H/W/32)*32)),'f4')/255-[.485,.456,.406])/[.229,.224,.225]
    with torch.inference_mode():y=M(torch.tensor(a.transpose(2,0,1)[None].astype('f4'))).logits;c=torch.nn.functional.interpolate(y,size=(h,w),mode='bilinear').argmax(1)[0].numpy().astype('u1')
    g=cv2.cvtColor(np.asarray(im),cv2.COLOR_RGB2GRAY);L=cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD).detect(g)[0].reshape(-1,4);L=L[np.hypot(L[:,2]-L[:,0],L[:,3]-L[:,1])>20]
    np.savez_compressed(o,z=z.astype('f2'),c=c,L=L.astype('f4'),size=(W,H),F=F);print(i,W,H,len(L),round(time.time()-t,1),'s',round(float((c==2).mean()),2),flush=True)
