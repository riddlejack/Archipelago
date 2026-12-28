import json,io,gzip,tarfile
from PIL import Image
W={}
for p in 0,1:W.update(json.load(open(f'w/wide_{p}.json')))
D='/mnt/project-files/findings/model-test/'
km={}
with gzip.open(D+'wide_fresh.jsonl.gz','wt') as g, tarfile.open(D+'photos_fresh.tar','w') as t:
    for k in sorted(W,key=int):
        if not W[k]:print('empty',k);continue
        n=f'p{500+int(k)}.jpg';km[n]=int(k);g.write(json.dumps({'photo':n,'refs':[x[:3] for x in W[k]]})+'\n')
        a=Image.open(f'img/{int(k):03d}.jpg').convert('RGB');a.thumbnail((1024,1024),Image.LANCZOS);b=io.BytesIO();a.save(b,'JPEG',quality=90);i=tarfile.TarInfo(n);i.size=b.tell();b.seek(0);t.addfile(i,b)
json.dump(km,open('w/kitmap_wide.json','w'));print(len(km),'photos',sum(len(W[str(k)]) for k in km.values()),'files')
