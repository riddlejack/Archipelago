"""pack.py DIR OUT SEED --drawn NAME=FOLDER [NAME=FOLDER ...]: the judges' pictures, numbered in a secret order.

Each is a real photo beside the drawing of it. With two engines both are in there, and nothing says which is which. Mixed in, to test the judges:
a photo beside another day's photo of the same spot (DIR/twins/NAMEa.jpg and b.jpg; there should be little to find), a drawing beside itself from a step
aside (nothing to find), and a drawing beside itself with one thing spoiled (that should be found). A spoiled view that hardly differs from the good one
(trees gone where none were in sight) is left out. Writes OUT/pictures/ and OUT-key.json, which no judge may see."""
import argparse,glob,json,os,random
import numpy as np
from PIL import Image

def beside(a,b,out):
    a,b=Image.open(a).convert('RGB'),Image.open(b).convert('RGB');h=min(a.height,b.height)
    if abs(a.height-b.height)<60:a,b=[x.crop((0,(x.height-h)//2,x.width,(x.height-h)//2+h)) for x in(a,b)]
    s=Image.new('RGB',(a.width+16+b.width,max(a.height,b.height)),'white');s.paste(a,(0,0));s.paste(b,(a.width+16,0));s.save(out,quality=88)
def changed(a,b):
    """the share of the picture that is plainly another color"""
    a,b=[np.asarray(Image.open(f).convert('RGB').resize((240,160),Image.BILINEAR)).astype(int) for f in(a,b)];return float((np.abs(a-b).max(2)>24).mean())
def pairs(d,drawn):
    split=json.load(open(f'{d}/split.json'));J=[]
    for name,folder in drawn.items():
        for i in split['open']+split['closed']:
            # (what could not be drawn has no picture: rank.py counts it as nothing at all)
            if os.path.exists(f'{folder}/{i}-p.jpg'):J.append((dict(what='place',id=i,engine=name,set='open' if i in split['open'] else 'closed'),f'{d}/ph/{i}.jpg',f'{folder}/{i}-p.jpg'))
        for f in sorted(glob.glob(f'{folder}/*-x*.jpg')+glob.glob(f'{folder}/*-near.jpg')):
            i,k=os.path.basename(f)[:-4].split('-');good=f'{folder}/{i}-p.jpg'
            if k=='near':J.append((dict(what='same',id=i,engine=name),good,f))
            elif changed(good,f)>.03:J.append((dict(what='spoiled',id=i,engine=name,fault=k[1:]),good,f))
            else:print('nothing to see, left out:',i,k)
    for a in sorted(glob.glob(f'{d}/twins/*a.jpg')):J.append((dict(what='twin',id=os.path.basename(a)[:-5]),a,a[:-5]+'b.jpg'))
    return J
if __name__=='__main__':
    A=argparse.ArgumentParser(description=__doc__,formatter_class=argparse.RawDescriptionHelpFormatter);A.add_argument('dir');A.add_argument('out');A.add_argument('seed');A.add_argument('--drawn',nargs='+',required=True)
    A.add_argument('--but',nargs='*',default=[],help='key files of earlier rounds, whose pairs are not wanted again');A.add_argument('--letter',default='p');a=A.parse_args()
    J=pairs(a.dir,dict(x.split('=') for x in a.drawn));old=[k for f in a.but for k in json.load(open(f)).values()];J=[j for j in J if j[0] not in old]
    random.Random(a.seed).shuffle(J);os.makedirs(f'{a.out}/pictures',exist_ok=True);key={}
    for n,(k,l,r) in enumerate(J):p=f'{a.letter}{n+1:03d}';key[p]=k;beside(l,r,f'{a.out}/pictures/{p}.jpg')
    json.dump(key,open(f'{a.out}-key.json','w'),indent=0);print(len(key),'pictures:',{w:sum(k['what']==w for k in key.values()) for w in('place','twin','same','spoiled')})
