import json,random,math,numpy as np,shutil,os
from pyproj import Transformer
from PIL import Image,ImageOps
B='x/egenioussBench/query_images/';T=Transformer.from_crs(25832,4326,always_xy=True)
def rd(f):
    o={}
    for l in open(B+f):
        if l[0]!='#' and l.strip():p=l.split();o[p[0]]=list(map(float,p[1:8]))
    return o
G=rd('val_gt_poses.txt');A=rd('val_android_poses.csv')
def Rq(q):w,x,y,z=q;return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def heads(q):
    R=Rq(q);return [math.degrees(math.atan2(v[0],v[1]))%360 for v in(R[:,2],R[2],-R[:,2],-R[2])]
N=[n for n in open(B+'val_gt_poses.txt').read().split() if n.endswith('.jpg')]
d=[math.dist(G[n][4:6],A[n][4:6]) for n in N if n in A];d=sorted(d);print(len(N),'photos; phone own position off by: median',round(np.median(d),2),'80%',round(d[int(.8*len(d))],2),'max',round(d[-1],2))
v=np.array([[A[n][4]-G[n][4],A[n][5]-G[n][5]] for n in N if n in A]);print('mean shift',v.mean(0).round(2))
print('extent',np.ptp(np.array([G[n][4:6] for n in N]),0).round(),'walk consistency',[heads(G[n][:4]) for n in N[:1]])
P=np.array([G[n][4:6] for n in N]);mv=[(math.degrees(math.atan2(*(P[i+3]-P[i])))%360) for i in range(0,60,6)];print([round(x) for x in mv]);print([[round(h) for h in heads(G[N[i]][:4])] for i in range(0,60,6)])
print(Image.open(B+'val/'+N[0]).size, dict(Image.open(B+'val/'+N[0]).getexif()))
D='/tmp/w/b/';r=random.Random(20261230);s=r.randrange(len(N));keep=[]
for i in list(range(s,len(N)))+list(range(s)):
    n=N[i];h=heads(G[n][:4])[2];p=G[n][4:6]
    if all(math.dist(p,q)>=12 or abs((h-g+180)%360-180)>=60 for _,q,g in keep):keep.append((n,p,h))
keep=keep[:60];r.shuffle(keep);S=[];g=open(D+'guesses.txt','w')
for j,(n,p,h) in enumerate(keep,1):
    lo,la=T.transform(*p);a=Image.open(B+'val/'+n).convert('RGB');a.save(D+f'img/{j:03d}.jpg',quality=95);S.append(dict(n=j,name=n,lat=la,lon=lo,f35=.8121*35.3,w=a.size[0],h=a.size[1],dir=h,id=j,url=''))
    t=r.uniform(0,360);m=r.uniform(0,100);g.write(f'{j} {la+m*math.cos(math.radians(t))/111320:.6f} {lo+m*math.sin(math.radians(t))/111320/math.cos(math.radians(la)):.6f} 0.16 x\n')
g.close();json.dump(S,open(D+'SEALED.json','w'));print('kept',len(S))
S2=Image.new('RGB',(8*200,-(-len(S)//8)*270))
for i in range(len(S)):
    a=Image.open(D+f'img/{i+1:03d}.jpg');a.thumbnail((200,267));S2.paste(a,(i%8*200,i//8*270))
S2.save(D+'w/s.jpg')
