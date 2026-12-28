import json,io,gzip,tarfile,glob
from PIL import Image,ImageOps
L={}
for f in glob.glob('w/l?.json'):L.update(json.load(open(f)))
D='/mnt/project-files/findings/model-test/';v=0;n=[0,0]
with gzip.open(D+'wide_gps.jsonl.gz','wt') as g, tarfile.open(D+'photos_gps.tar','w') as t:
    for k in sorted(L,key=int):
        d=L[k]
        a=Image.open(f'/tmp/w/f/img/{int(k):03d}.jpg').convert('RGB');a.thumbnail((1024,1024),Image.LANCZOS);b=io.BytesIO();a.save(b,'JPEG',quality=90);b=b.getvalue()
        for j,(o,R) in enumerate(((100,d['t']),(300,d['c'][1] if d['c'] else []))):
            if len(R)<(1 if j==0 else 20):continue
            m=f'p{o+int(k)}.jpg';g.write(json.dumps({'photo':m,'refs':[x[:3] for x in R]})+'\n');i=tarfile.TarInfo(m);i.size=len(b);t.addfile(i,io.BytesIO(b));n[j]+=1;v+=sum(6 if x[1] else 1 for x in R)
print('true',n[0],'controls',n[1],'views',v)
