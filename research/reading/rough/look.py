#!/usr/bin/env python3
"""look.py ID [reading.json] : photo with the map (or your reading) laid over it, a plan, and a table of the houses. Writes view.jpg and plan.jpg in places/ID/.
look.py ID [reading.json] at u,v u,v=L5 u,v=A20 ... : what a pixel of view.jpg is. u,v alone: on the ground -> a,l. =L5: on an upright plane at l=5 -> a,h. =A20: on an upright plane at a=20 -> l,h."""
import sys,json,math
from place import *
from PIL import Image,ImageDraw,ImageFont
I=sys.argv[1];rd=next((json.load(open(a)) for a in sys.argv[2:] if a.endswith('.json')),{})
if 'try' in sys.argv: rd={**rd,'camera':{k:float(v) for k,v in (q.split('=') for q in sys.argv[sys.argv.index('try')+1].split(','))}}
c=Cam(I,rd.get('camera'))
if 'around' in sys.argv:
    J=json.load(open(AT(I,'job.json')));w=sys.argv[sys.argv.index('around')+1:];z0=[float(t) for t in w[0].split(',')] if w else None;big=J.get('circle') and not z0;PX=1900 if big else 1500;R=J['circle']+60 if big else 130;c.ox,c.oz=(c.hx+z0[0],c.hz-z0[1]) if z0 else (c.hx,c.hz);k=PX/2/R;im=Image.new('RGB',(PX,PX),'white');d=ImageDraw.Draw(im);F=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',n);q=lambda x,z:(PX/2+(x-c.ox)*k,PX/2+(z-c.oz)*k);
    for n,(s,p,f) in enumerate(c.houses()):
        r=[q(*c.xz(*t)) for t in f];d.polygon(r,outline='#444',fill='#e8dcc8');m=(sum(t[0] for t in r)/len(r),sum(t[1] for t in r)/len(r));big or d.text(m,s,fill='#a00',font=F(14),anchor='mm')
    named=set()
    for e,l in c.lines():
        P=[q(*t) for t in l];d.line(P,fill='#3060c0',width=4 if e['props'].get('class') not in('footway','path','steps','cycleway') else 1);n=e['props'].get('names');n=(n or {}).get('primary') if isinstance(n,dict) else n
        t=[p for p in P if 0<p[0]<PX and 0<p[1]<PX]
        if n and t and n not in named: named.add(n);d.text(t[len(t)//2],n,fill='#003090',font=F(18))
    for g in range(50 if big else 20,int(R),50 if big else 20): d.ellipse([PX/2-g*k,PX/2-g*k,PX/2+g*k,PX/2+g*k],outline='#ccc');d.text((PX/2+3,PX/2-g*k),str(g),fill='#888',font=F(12))
    d.ellipse([PX/2-7,PX/2-7,PX/2+7,PX/2+7],fill='#0a0');z=J.get('sun')
    if z: t=math.radians(z[0]);d.line([(PX/2,PX/2),(PX/2+PX*.46*math.sin(t),PX/2-PX*.46*math.cos(t))],fill='#f0a000',width=3);d.text((PX/2+PX*.46*math.sin(t),PX/2-PX*.46*math.cos(t)),'sun',fill='#f0a000',font=F(20))
    d.text((8,8),('north is up; green: middle of the circle; rings every 50 m' if big else 'north is up; green: '+('%g m east, %g m north of the middle'%tuple(z0) if z0 else 'where the phone says it was')+'; rings every 20 m'),fill='black',font=F(18));im.save(AT(I,'around.jpg'),quality=88);print('around.jpg written. The sun stood at compass',*(['%d, %d degrees high'%tuple(z)] if z else ['?']),'| facing by the compass:',c.v['yaw'] if J.get('facing',True) else 'not known (the tools start at north, 0)');sys.exit()
im=Image.open(AT(I,'photo.jpg')).convert('RGB');VW=1600;S=VW/c.W;im=im.resize((VW,round(c.H*S)))
if 'at' in sys.argv:
    for q in sys.argv[sys.argv.index('at')+1:]:
        p,_,m=q.partition('=');u,v=(float(t)/S for t in p.split(','));a,h,l=c.ray(u,v)
        t=(-c.v['up']/h if h<0 else math.nan) if not m else float(m[1:])/(l if m[0]=='L' else a);r=(t*a,t*l) if not m else (t*a if m[0]=='L' else t*l,c.v['up']+t*h);print(q,'->',{'':'a,l','L':'a,h','A':'l,h'}[m[:1]],*(round(x,1) for x in r))
    sys.exit()
FT=lambda n:ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',n);d=ImageDraw.Draw(im,'RGBA')
def seg(A,B,col,w=2):
    A,B=c.cam(*A),c.cam(*B)
    if A[2]<.3 and B[2]<.3: return
    if A[2]<.3 or B[2]<.3:
        if A[2]<.3: A,B=B,A
        t=(A[2]-.3)/(A[2]-B[2]);B=tuple(A[i]+(B[i]-A[i])*t for i in range(3))
    d.line([tuple(k*S for k in c.scr(A)),tuple(k*S for k in c.scr(B))],fill=col,width=w)
PW=1300;sc=PW/170;plan=Image.new('RGB',(PW,PW),'white');D=ImageDraw.Draw(plan,'RGBA');pp=lambda a,l:(PW/2+l*sc,PW-90-a*sc)
co=['#e6194b','#3cb44b','#4363d8','#f58231','#911eb4','#008080','#9a6324','#800000','#808000','#000075','#f032e6']
for q,l in c.lines():
    P=[c.al(*p) for p in l]
    for A,B in zip(P,P[1:]): D.line([pp(*A),pp(*B)],fill='#666',width=5 if q is c.own else 2);seg((A[0],0,A[1]),(B[0],0,B[1]),'#ffff0090')
def bx(b): return [(b[0],b[2]),(b[1],b[2]),(b[1],b[3]),(b[0],b[3])]
say={h.get('id'):h for h in rd.get('houses',[])};L=[]
for n,p,f in c.houses():
    s=say.get(n,{})
    if s.get('gone'): continue
    L.append((n,s.get('eaves') or p.get('height') or (p.get('num_floors') or 0)*3.1 or 6,s.get('rise',0),bx(s['box']) if s.get('box') else f,p,bool(s)))
L=[(n,h,r,f,p,t) for n,h,r,f,p,t in L]+[(h.get('id',f'new{i}'),h['eaves'],h.get('rise',0),bx(h['box']),{},True) for i,h in enumerate(rd.get('houses',[])) if h.get('box') and not str(h.get('id','')).startswith('H')]
print('house  far  a from..to  l from..to  map height  floors  class  name')
for i,(n,h,r,f,p,told) in enumerate(L):
    k=co[i%len(co)];a=[q[0] for q in f];l=[q[1] for q in f];m=(sum(a)/len(a),sum(l)/len(l));D.polygon([pp(*q) for q in f],outline=k,fill=k+'30');D.text(pp(*m),n,fill=k,font=FT(15));C=c.cam(m[0],h,m[1]);see=max(a)>1 and min(abs(q[1])/max(1,q[0]) for q in f if q[0]>0)<1.6
    if not see or min(math.hypot(*q) for q in f)>130: continue
    for A,B in zip(f,f[1:]+f[:1]): seg((A[0],0,A[1]),(B[0],0,B[1]),k,2);seg((A[0],h,A[1]),(B[0],h,B[1]),k,3);seg((A[0],0,A[1]),(A[0],h,A[1]),k,2)
    if C[2]>.5: d.text(tuple(q*S for q in c.scr(C)),n,fill=k,font=FT(20))
    nm=p.get('names');nm=(nm or {}).get('primary') if isinstance(nm,dict) else nm;print(n,round(min(math.hypot(*q) for q in f)),f'{min(a):.0f}..{max(a):.0f}',f'{min(l):.0f}..{max(l):.0f}',p.get('height') and round(p['height'],1),p.get('num_floors'),p.get('class') or p.get('subtype'),nm or '')
G='#00ffff'
for a in(3,5,8,12,16,20,30,40,60,80,110):
    for l in(-12,-8,-4,0,4,8,12):
        C=c.cam(a,0,l)
        if C[2]>.4:
            x,y=(q*S for q in c.scr(C))
            if 0<x<VW and 0<y<im.height: d.line([(x-5,y),(x+5,y)],fill=G,width=2);d.line([(x,y-4),(x,y+4)],fill=G,width=2);a<45 and d.text((x+4,y-14),f'{a},{l}',fill=G,font=FT(12))
for t in rd.get('trees',[]):
    a,l,h,r=(t[k] for k in 'alhr');seg((a,0,l),(a,h,l),'#00ff00',3);seg((a,h*.6,l-r),(a,h*.6,l+r),'#00ff00',2);X,Y=pp(a,l);D.ellipse([X-r*sc,Y-r*sc,X+r*sc,Y+r*sc],outline='#0a0')
for k,col in(('lamps','#ff00ff'),('poles','#ff00ff'),('signs','#ff8800')):
    for t in rd.get(k,[]): seg((t['a'],0,t['l']),(t['a'],t.get('h',6),t['l']),col,3);X,Y=pp(t['a'],t['l']);D.ellipse([X-4,Y-4,X+4,Y+4],fill=col)
for k,col in(('hedges','#7fff00'),('fences','#ffffff')):
    for t in rd.get(k,[]):
        for A,B in zip(t['line'],t['line'][1:]): seg((A[0],0,A[1]),(B[0],0,B[1]),col);seg((A[0],t['h'],A[1]),(B[0],t['h'],B[1]),col);D.line([pp(*A),pp(*B)],fill='#0a0' if k=='hedges' else '#a00',width=3)
for st in roads(rd):
    for e in(-1,1):
        P=beside(st['line'],e*st['width']/2)
        for A,B in zip(P,P[1:]): seg((A[0],0,A[1]),(B[0],0,B[1]),'#ff0000',2);D.line([pp(*A),pp(*B)],fill='#f00')
hw=c.W/2/c.foc;t=math.radians(c.v['yaw']-c.axis)
for e in(-1,1): b=t+e*math.atan(hw);D.line([pp(0,0),pp(130*math.cos(b),130*math.sin(b))],fill='#0a0',width=2)
for q in range(20,150,20): D.text((PW/2+4,pp(q,0)[1]),str(q),fill='#090',font=FT(13))
for t in rd.get('wires',[]):
    for A,B in zip(t['line'],t['line'][1:]): h=t.get('h',8);seg((A[0],(A+[h])[2],A[1]),(B[0],(B+[h])[2],B[1]),'#ff80ff',2)
for t in rd.get('signals',[]):
    seg((t['a'],0,t['l']),(t['a'],t.get('h',3.5),t['l']),'#ff8800',3)
    if t.get('arm'): seg((t['a'],t.get('h',3.5),t['l']),(t['a'],t.get('h',3.5),t['l']+t['arm']),'#ff8800',3)
for t in rd.get('shops',[]):
    C=c.cam(t['a'],3.2,t['l'])
    if C[2]>.5: d.text(tuple(q*S for q in c.scr(C)),t['name'],fill='#ff8800',font=FT(16))
for t in rd.get('boxes',[]):
    for e in(-1,1): seg((t['a'],t.get('up',0),t['l']+e*t['w']/2),(t['a'],t.get('up',0)+t['h'],t['l']+e*t['w']/2),'#ff8800',2)
for g in rd.get('ground',[]):
    for A,B in zip(g['ring'],g['ring'][1:]+g['ring'][:1]): seg((A[0],0,A[1]),(B[0],0,B[1]),'#b0ff60',1);D.line([pp(*A),pp(*B)],fill='#8a0')
for a,l in rd.get('crossings',[]): seg((a,0,l-2),(a,0,l+2),'#ff0000',4);seg((a-2,0,l),(a+2,0,l),'#ff0000',4)
if 'crop' in sys.argv:
    q=[float(t) for t in sys.argv[sys.argv.index('crop')+1].split(',')];src=Image.open(AT(I,'photo.jpg')).convert('RGB') if not rd else im;k=src.width/VW
    o=src.crop([round(t*k) for t in q]);z=min(1500/o.width,1200/o.height);o.resize((round(o.width*z),round(o.height*z)),3).save(AT(I,'crop.jpg'),quality=90);print('crop.jpg is',q,'of view.jpg,',round(z*k,2),'times as large');sys.exit()
im.save(AT(I,'view.jpg'),quality=88);plan.save(AT(I,'plan.jpg'),quality=88)
print('streets of the map near by, as lines of a,l:');seen=0
def name(p): n=p.get('names');return ((n or {}).get('primary') if isinstance(n,dict) else n) or 'no name'
W=[]
for q,l in c.lines():
    P=[c.al(*p) for p in l];K=[p for p in P if math.hypot(*p)<130];d=c_=min(math.hypot(P[i][0]+(P[i+1][0]-P[i][0])*k/9,P[i][1]+(P[i+1][1]-P[i][1])*k/9) for i in range(len(P)-1) for k in range(10))
    if d<60: W.append((d,name(q['props']),q['props'].get('class'),[tuple(round(v) for v in p) for p in (P if len(P)<7 else P[::max(1,len(P)//6)]+P[-1:])]))
for d,n,k,P in sorted(W,key=lambda q:q[0])[:12]: print(f'  {d:.0f} m off',n,k,*P)
print('camera',c.v['up'],'m up, looks',round((c.v['yaw']-c.axis+180)%360-180),'degrees to the right of a, lens',round(c.v['vfov'],1),'degrees from top to bottom | view.jpg is',im.size)
