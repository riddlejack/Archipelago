#!/usr/bin/env python3
"""Find where a photo was taken by lining it up with the map's houses. Run in this folder; needs numpy, scipy and pillow.
python3 cam.py plan ID [x y half]                       ID/plan.jpg: the map from above, north up, house and corner numbers. half = meters shown each way (60 if left out; corner numbers up to 120)
python3 cam.py names ID [part of a name]                street, house and business names on the map with their spots, to compare with signs in the photo
python3 cam.py view ID x y facing [pitch] [roll] [up] [focal]   ID/view.jpg: the map's houses drawn over the photo as seen from there; ID/plan.jpg shows the view in green
python3 cam.py crop ID u v half                         ID/crop.jpg: part of the photo enlarged
python3 cam.py solve ID ITEM ITEM ITEM ...   finds the camera from what you recognized. Three kinds of item:
        u,v=H12.3          this pixel lies on the upright edge of that house corner
        u,v=H12.3f         the same, and the pixel is the corner's foot on the ground
        u,v,u,v=H12.3-4    these two pixels lie on one level line of the wall between corners 3 and 4: a ledge, a row of window sills, the eaves
x meters east, y meters north of the start; facing in degrees from north over east; pitch and roll in degrees (up and clockwise positive); up = height of the camera over the ground, 1.6 m if left out; solve finds it from the feet you give. Focal length in pixels: from job.json if left out; solve corrects it within what job.json allows (focal_give)."""
import sys,json,math,numpy as np
from PIL import Image,ImageDraw,ImageFont
def R_(yaw,pitch,roll):          # world (east, north, up) to camera (right, down, ahead)
    a,p,r=np.radians([yaw,pitch,roll]);f=np.array([math.sin(a)*math.cos(p),math.cos(a)*math.cos(p),math.sin(p)]);x=np.array([math.cos(a),-math.sin(a),0]);y=np.cross(f,x);c,s=math.cos(r),math.sin(r);return np.stack([c*x+s*y,-s*x+c*y,f])
def load(i):J=json.load(open(f'{i}/job.json'));M=json.load(open(f'{i}/map.json'));return J,M,{h['id']:h for h in M['houses']}
def high(h):return h['height'] or (h['floors']*3.2 if h['floors'] else None)
def font(n):
    for f in('DejaVuSans-Bold.ttf','/System/Library/Fonts/Supplemental/Arial Bold.ttf','Arial Bold.ttf','arial.ttf'):
        try:return ImageFont.truetype(f,n)
        except OSError:pass
    return ImageFont.load_default()
CO=['#e6194b','#148a34','#4363d8','#d9630f','#911eb4','#007a7a','#9a6324','#800000','#707000','#000075','#c71585']
def plan(i,x=0,y=0,half=60,cam=None):
    J,M,_=load(i);N=1600;s=N/2/half;p=lambda q:(N/2+(q[0]-x)*s,N/2-(q[1]-y)*s);im=Image.new('RGB',(N,N),'white');d=ImageDraw.Draw(im,'RGBA');F=font(20);f=font(14)
    for l in M['streets']:d.line([p(q) for q in l['line']],fill='#e8c200',width=5 if half<=120 else 2)
    told=set()
    for l in M['streets']:
        for q in l['line'][len(l['line'])//2:][:1]:
            if l['name'] and (half<=150 or l['name'] not in told) and max(abs(q[0]-x),abs(q[1]-y))<half:d.text(p(q),l['name'],fill='#8a7400',font=f);told.add(l['name'])
    if half<=100:
        for q in M['places']:
            if max(abs(q['x']-x),abs(q['y']-y))<half:a,b=p((q['x'],q['y']));d.rectangle((a-2,b-2,a+2,b+2),fill='#666');d.text((a+4,b-6),q['name'][:28],fill='#666',font=f)
    if cam is not None:
        fv=math.degrees(math.atan(J['width']/2/J['focal']));P=[p((cam[0]+r*math.sin(math.radians(cam[2]+a)),cam[1]+r*math.cos(math.radians(cam[2]+a)))) for a,r in((0,0),(-fv,half*1.2),(fv,half*1.2))];d.polygon(P,fill=(0,180,0,45),outline=(0,140,0,255))
    for k,h in enumerate(M['houses']):
        P=[p(q) for q in h['outline']];c=CO[k%len(CO)]
        if not any(-50<a<N+50 and -50<b<N+50 for a,b in P):continue
        d.line(P,fill=c,width=3);m=np.mean(P[:-1],0)
        if half<=250 or np.ptp([q[0] for q in P])>30:d.text((m[0]-18,m[1]-10),h['id'],fill=c,font=F if half<=150 else f)
        for n,(a,b) in enumerate(P[:-1] if half<=120 else []):
            if 0<a<N and 0<b<N:t=np.array([a,b])+(m-[a,b])*min(.3,14/(1+np.hypot(*(m-[a,b]))));d.ellipse((a-3,b-3,a+3,b+3),fill=c);d.text((t[0]-6,t[1]-7),str(n),fill=c,font=f)
    a,b=p((0,0));d.line((a-14,b,a+14,b),fill='black',width=3);d.line((a,b-14,a,b+14),fill='black',width=3);d.text((a+10,b+8),'start',fill='black',font=F);u=10 if half<=120 else 100;d.line((60,N-40,60+u*s,N-40),fill='black',width=6);d.text((60,N-75),'%d m'%u,fill='black',font=F);d.text((N-60,20),'N up',fill='black',font=f);im.save(f'{i}/plan.jpg',quality=92)
def view(i,x,y,yaw,pitch=0,roll=0,up=1.6,focal=None):
    J,M,_=load(i);im=Image.open(f'{i}/photo.jpg').convert('RGB');W,H=im.size;F=focal or J['focal'];R=R_(yaw,pitch,roll);O=np.array([x,y,up]);d=ImageDraw.Draw(im,'RGBA');f=font(18);Q=[]
    def pr(A,B):
        a,b=R@(np.array(A)-O),R@(np.array(B)-O)
        if a[2]<.3 and b[2]<.3:return None
        if a[2]<.3:a=b+(a-b)*(b[2]-.3)/(b[2]-a[2])
        if b[2]<.3:b=a+(b-a)*(a[2]-.3)/(a[2]-b[2])
        return [(W/2+F*q[0]/q[2],H/2+F*q[1]/q[2]) for q in(a,b)]
    S=[(np.array(a),np.array(b)) for h in M['houses'] for a,b in zip(h['outline'][:-1],h['outline'][1:])];A=np.array([s[0] for s in S]);E=np.array([s[1] for s in S])-A
    def seen(q):              # is this point of a wall hidden by a nearer wall?
        D=np.array(q[:2])-O[:2];den=D[0]*E[:,1]-D[1]*E[:,0];den=np.where(abs(den)<1e-9,1e-9,den);w=A-O[:2];t=(w[:,0]*E[:,1]-w[:,1]*E[:,0])/den;u=(w[:,0]*D[1]-w[:,1]*D[0])/den;return not ((t>.01)&(t<.985)&(u>=0)&(u<=1)).any()
    for k,h in enumerate(M['houses']):
        c=CO[k%len(CO)];z=high(h);t=z or 7.;P=h['outline'][:-1];n=len(P);v=[seen(np.array(q)+(np.array(q)-O[:2])*0) for q in P]
        for j in range(n):
            a,b=P[j],P[(j+1)%n];m=(np.array(a)+b)/2
            if max(math.dist(a,O[:2]),math.dist(b,O[:2]))>300:continue
            if seen(m):
                for q in((0,t) if z else (0,)):
                    l=pr((*a,q),(*b,q))
                    if l:d.line(l,fill=c,width=3)
            if v[j]:
                l=pr((*a,0),(*a,t))
                if l:
                    d.line(l,fill=c,width=3 if z else 1);g=pr((*a,1.),(*a,1.6))
                    if g and 0<g[1][0]<W-60:d.text((g[1][0]+3,g[1][1]-8),f"{h['id']}.{j}",fill=c,font=f,stroke_width=2,stroke_fill='white')
    im.save(f'{i}/view.jpg',quality=90);plan(i,x,y,60,(x,y,yaw))
def solve(i,items):
    from scipy.optimize import least_squares
    J,M,B=load(i);W,H,F=J['width'],J['height'],J['focal'];T=[]
    for s in items:
        px,c=s.split('=');px=[float(t) for t in px.split(',')];foot=c.endswith('f');h,n=c.rstrip('f').split('.');ray=lambda u,v:np.array([(u-W/2)/F,(v-H/2)/F,1.]);P=B[h]['outline']
        if len(px)==4:a,b=n.split('-');e=np.array(P[int(b)])-P[int(a)];T.append(((ray(*px[:2]),ray(*px[2:])),np.array([*e/np.hypot(*e),0]),'wall',s))
        else:T.append((ray(*px),np.array(P[int(n)]),foot,s))
    facts=sum(2 if t[2] is True else 1 for t in T)
    if facts<4 or not any(t[2]!='wall' for t in T):print('Not enough. An upright edge counts 1, a foot 2, a wall line 1: give 4 or more, 5 or more to have a check.');return
    def miss(q,T=T):
        R=R_(q[2],q[3],q[4]);o=[]
        z=np.array([math.exp(-q[6]),math.exp(-q[6]),1.])
        for r,c,foot,_ in T:
            if foot=='wall':m=np.cross(r[0]*z,r[1]*z);m/=np.linalg.norm(m);o.append(math.degrees(math.asin(np.clip((R.T@m)@c,-1,1))));continue
            d=R.T@(r*z);e=c-q[:2];a=math.degrees(math.atan2(d[0],d[1])-math.atan2(e[0],e[1]));o.append((a+180)%360-180)
            if foot:o.append(math.degrees(math.atan2(d[2],math.hypot(d[0],d[1]))-math.atan2(-q[5],math.hypot(*e))))
        return np.array(o)
    f=lambda q,T:np.r_[miss(q,T)/.3,(q[3]-0)/8,q[4]/3,(q[5]-J.get('up',1.6))/J.get('up_give',.4),q[6]/J.get('focal_give',.02)]
    def best(T,near=None):
        if near is not None:return least_squares(f,near,args=(T,),loss='soft_l1',f_scale=3.)
        c=np.mean([t[1] for t in T if t[2]!='wall'],0);L=[]
        for dist in(12,35,90):
            for k in range(8):
                e=dist*np.array([math.sin(k*.7854),math.cos(k*.7854)]);L.append(least_squares(f,[*(c-e),k*45.,0,0,J.get('up',1.6),0],args=(T,),loss='soft_l1',f_scale=3.,max_nfev=40))
        return min(L,key=lambda s:s.cost)
    s=best(T);q=s.x;F2=F*math.exp(q[6]);print('camera: x %.1f y %.1f facing %.1f pitch %.1f roll %.1f up %.2f focal %.0f'%(q[0],q[1],q[2]%360,q[3],q[4],q[5],F2));r=iter(miss(q))
    for t in T:print('  %s misses by %.1f degrees%s'%(t[3],next(r),', %.1f up or down'%next(r) if t[2] is True else ''))
    if facts>5:
        P=[best(T[:k]+T[k+1:],q).x for k in range(len(T))];print('leave one item out and the spot moves by at most %.1f m:'%max(math.dist(p[:2],q[:2]) for p in P),' '.join('%.1f'%math.dist(p[:2],q[:2]) for p in P))
    view(i,*q[:6],F2);print('drawn in view.jpg and plan.jpg')
if __name__=='__main__':
    a=sys.argv
    if len(a)<3:print(__doc__);sys.exit()
    n=[float(v) for v in a[3:]] if a[1] not in('solve','names') else 0
    if a[1]=='names':
        M=load(a[2])[1];w=' '.join(a[3:]).lower()
        for l in M['streets']:
            if l['name'] and w in l['name'].lower():print('street',l['name'],'around',l['line'][len(l['line'])//2])
        for q in M['places']+[dict(name=h['name'],kind='house '+h['id'],x=h['outline'][0][0],y=h['outline'][0][1]) for h in M['houses'] if h.get('name')]:
            if w in q['name'].lower():print(q['kind'],q['name'],q['x'],q['y'])
    elif a[1]=='plan':plan(a[2],*n)
    elif a[1]=='view':view(a[2],*n)
    elif a[1]=='solve':solve(a[2],a[3:])
    elif a[1]=='crop':im=Image.open(f'{a[2]}/photo.jpg');u,v,h=n;im.crop((int(u-h),int(v-h*.75),int(u+h),int(v+h*.75))).resize((1600,1200)).save(f'{a[2]}/crop.jpg',quality=92)
