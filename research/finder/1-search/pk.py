import json,gzip,glob,tarfile,io
from PIL import Image,ImageOps
O={};
for f in glob.glob('/tmp/w/j/e1_?.json'):O.update(json.load(open(f)))
D='/mnt/project-files/findings/model-test/';v=0;n=0;s=0
with gzip.open(D+'near25.jsonl.gz','wt') as g,tarfile.open(D+'photos_near25.tar','w') as t:
    for k in sorted(O,key=int):
        m=f'p{100+int(k)}.jpg';a=Image.open(f'/tmp/w/f/img/{int(k):03d}.jpg').convert('RGB');z=a.size;a.thumbnail((1600,1600),Image.LANCZOS);b=io.BytesIO();a.save(b,'JPEG',quality=92);b=b.getvalue();i=tarfile.TarInfo(m);i.size=len(b);t.addfile(i,io.BytesIO(b))
        for w,r in O[k].items():
            if len(r['refs'])<2:print(k,w,'too few');continue
            g.write(json.dumps({'search':f'{m[:4]}-{w}','photo':m,'refs':[[d['id'],int(bool(d.get('is_pano'))),d['thumb_original_url'] if d.get('is_pano') else d['thumb_2048_url']] for d in r['refs']]})+'\n');n+=1;v+=sum(6 if d.get('is_pano') else 1 for d in r['refs'])
        s=max(s,max(z))
print(len(O),'photos',n,'searches',v,'views, largest source',s)
