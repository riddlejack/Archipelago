"""A sheep, modelled as one skin over bone and muscle and measured against photos of standing ones. x runs forward, y up, z to the side; the unit is its height at the shoulder. `python bake.py sheep` makes its file."""
import numpy as np
from sdf import *
from scipy.ndimage import map_coordinates
LEN=1.22; X=lambda q:(q-.5)*LEN; D=np.pi/180
NECK=dict(x=X(.84)-.02,y=.76,len=.43,a0=30*D,a1=58*D); HEAD=dict(len=.335,a=-42*D,back=.075)
def arc(L,a,b,t):
    d=b-a;q=a+d*t; return L*(np.sin(q)-np.sin(a))/d,-L*(np.cos(q)-np.cos(a))/d,q
ex,ey,_=arc(NECK['len'],NECK['a0'],NECK['a1'],1.); PX,PY=NECK['x']+ex,NECK['y']+ey
ha=HEAD['a'];C,S=np.cos(ha),np.sin(ha); HL=HEAD['len']
def headspace(P):
    dx,dy=P[...,0]-PX,P[...,1]-PY; return np.stack([C*dx+S*dy+HEAD['back'],-S*dx+C*dy,P[...,2]],-1)
FX,HX=X(.79),X(.15)
top=lut([(0,.67),(.03,.79),(.09,.905),(.20,.975),(.38,.985),(.60,.975),(.78,.990),(.90,.97),(.96,.90),(1,.78)])
low=lut([(0,.63),(.05,.48),(.14,.41),(.28,.365),(.46,.325),(.64,.325),(.80,.35),(.91,.42),(.97,.52),(1,.62)])
wid=lut([(0,.03),(.04,.155),(.12,.215),(.25,.240),(.45,.262),(.64,.250),(.80,.215),(.92,.165),(1,.09)])
def torso(P): return trunk(P,LEN,top,low,wid,.50,2.3)
R=np.random.default_rng(4).random((23,23,23)).astype(F)
def lump(P,f,s=0): # smooth noise, -.5 to .5
    c=[(P[...,i]*f+7.3+s*3.1)%23 for i in range(3)]; return map_coordinates(R,c,order=3,mode='grid-wrap',prefilter=False)*1.5-.75
def claw(q,x,z):
    """a cloven foot: two pointed toes"""
    h=np.clip(q[...,1],0,.07); o=1e9
    for s in(-1,1):
        cx=x+.018-h*.42; cz=z+s*(.0155-h*.02); dx,dz=(q[...,0]-cx),(q[...,2]-cz); d=np.sqrt((dx*.62)**2+(dz*1.25)**2)-(.0225-h*.06+np.clip(-dx,-.05,.02)*.12); o=np.minimum(o,smax(smax(d,q[...,1]-.052+(q[...,0]-x)*-.30,.004),-(q[...,1]-.001),.003))
    return o
def shank(q,x,z,hind):
    if not hind:
        d=cone(q,(x-.004,.62,z-.004),(x+.002,.36,z),.080,.040,.8); d=smin(d,ell(q,(x+.006,.325,z),(.036,.048,.036)),.018); d=smin(d,cone(q,(x+.004,.30,z),(x+.002,.13,z),.0255,.0230,.95),.018); d=smin(d,cone(q,(x-.020,.30,z),(x-.020,.13,z),.0125,.0125,.85),.009)
        d=smin(d,ell(q,(x-.002,.110,z),(.032,.030,.032)),.014); d=smin(d,cone(q,(x-.026,.098,z-.010),(x-.028,.092,z+.010),.0085,.0085),.008); d=smin(d,cone(q,(x+.002,.10,z),(x+.022,.055,z),.0245,.0255),.012); return smin(d,claw(q,x+.024,z),.004)
    d=cone(q,(x+.01,.66,z-.02),(x-.030,.42,z),.115,.052,.7); d=smin(d,cone(q,(x-.020,.44,z),(x-.070,.30,z),.050,.033,.8),.03); d=smin(d,cone(q,(x-.085,.42,z),(x-.112,.325,z),.022,.0155,.8),.02)
    d=smin(d,ell(q,(x-.078,.292,z),(.036,.046,.033),-.2),.018); d=smin(d,cone(q,(x-.074,.27,z),(x-.054,.13,z),.0265,.0235,.92),.018); d=smin(d,cone(q,(x-.098,.27,z),(x-.077,.13,z),.0130,.0125,.85),.009)
    d=smin(d,ell(q,(x-.054,.112,z),(.033,.031,.0325)),.014); d=smin(d,cone(q,(x-.078,.100,z-.010),(x-.080,.094,z+.010),.0085,.0085),.008); d=smin(d,cone(q,(x-.050,.10,z),(x-.030,.055,z),.0245,.0255),.012); return smin(d,claw(q,x-.026,z),.004)
nup=lut([(0,.215),(.2,.200),(.5,.165),(.8,.112),(1,.058)]); ndn=lut([(0,.235),(.2,.200),(.5,.160),(.8,.118),(1,.074)]); nwd=lut([(0,.185),(.2,.175),(.5,.155),(.8,.122),(1,.084)])
def fleece(P,rough=True):
    d=torso(P)
    n=ring(P,NECK['x'],NECK['y'],NECK['a0'],NECK['a1'],NECK['len'],nup,ndn,nwd,2.1); d=smin(d,n,.09)
    d=smin(d,cone(P,(HX+.02,.62,.120),(HX-.052,.385,.128),.150,.070,.72),.06); d=smin(d,cone(P,(FX-.005,.62,.110),(FX-.004,.42,.115),.105,.062,.85),.06)
    d=smin(d,cone(P,(-.555,.80,0),(-.600,.60,0),.050,.034),.05)              # the tail in its wool
    d=smin(d,ell(headspace(P),(.024,.000,0),(.072,.038,.066)),.05)             # a cap of wool between the ears
    if rough: d=d+.030*lump(P*np.array([1,.55,1],F),9)+.020*lump(P*np.array([1,.6,1],F),19,1)
    return d
hup=lut([(0,.035),(.08,.060),(.20,.074),(.34,.072),(.50,.064),(.66,.060),(.80,.054),(.92,.044),(1,.016)])
hdn=lut([(0,.050),(.10,.085),(.22,.098),(.34,.088),(.48,.066),(.62,.054),(.76,.049),(.88,.046),(.95,.040),(1,.016)])
hwd=lut([(0,.050),(.08,.068),(.20,.076),(.32,.074),(.44,.060),(.58,.050),(.72,.045),(.84,.043),(.93,.038),(1,.018)])
def head(P):
    q=headspace(P); z=np.abs(q[...,2]); q=np.stack([q[...,0],q[...,1],z],-1); d,_,_=loft(q,[(0,0),(HL,0)],hup,hdn,hwd,2.25); A=lambda t,u,w:(t*HL,u,w)
    d=smin(d,ell(q,A(.26,-.034,.036),(.066,.056,.040)),.022); d=smin(d,cone(q,A(.26,.050,.054),A(.42,.043,.050),.0185,.0135),.018)
    d=smax(d,-cone(q,A(.47,.018,.075),A(.62,.014,.062),.0125,.0095),.02)
    e=A(.365,.0245,.0640); d=smax(d,-ell(q,e,(.0205,.0125,.0125)),.005)
    d=smin(d,cone(q,A(.305,.027,.0675),A(.370,.0400,.0670),.0055,.0062),.006); d=smin(d,cone(q,A(.370,.0400,.0670),A(.425,.0200,.0595),.0062,.0045),.006)
    d=smin(d,cone(q,A(.305,.027,.0675),A(.365,.0120,.0690),.0045,.0045),.006); d=smin(d,cone(q,A(.365,.0120,.0690),A(.425,.0200,.0595),.0045,.0045),.006)
    d=smin(d,ell(q,A(.92,.008,.020),(.030,.031,.024)),.014); d=smin(d,ell(q,A(.89,-.034,0),(.030,.0165,.022)),.012)
    # nostrils slant down to the middle of the lip like a Y
    d=smax(d,-cone(q,A(.935,.030,.028),A(.990,.008,.012),.0055,.0042),.004); d=smax(d,-cone(q,A(1.015,.004,.0),A(1.010,-.018,.0),.0030,.0024),.004)
    m=smax(np.abs(q[...,1]+.0200-.05*np.clip((q[...,0]/HL-.80),0,.2))-.0006,-(q[...,0]-.80*HL),.004); return smax(d,-smax(m,-(d+.008),.003),.006)
def ear(P):
    q=headspace(P).copy(); q[...,2]=np.abs(q[...,2]); b=np.array([.060,.045,.064]); tip=b+np.array([-.022,-.004,.130]); L=np.linalg.norm(tip-b); u=(tip-b)/L; e=(q-b)@u; t=np.clip(e/L,0,1)
    face=np.array([.90,-.42,.05]); face-=u*(face@u); face/=np.linalg.norm(face); side=np.cross(face,u); w=np.interp(t,[0,.2,.5,.78,1],[.017,.029,.0315,.0215,.003]); v=q-(b+t[...,None]*(tip-b)); a=v@side;c=v@face; over=np.maximum(np.maximum(-e,e-L),0)
    r=np.sqrt(a*a+(c*1.5)**2); out=np.sqrt(np.maximum(r-w,0)**2+over**2)+np.minimum(r-w,0); cut=np.sqrt(a*a+((c-w*.50)*1.25)**2)-w*np.interp(t,[0,.12,.3,1],[0,.7,.98,.9]); return smax(out,-(cut+.0035),.003)
def fold(P): A=P.astype(F).copy(); A[...,2]=np.abs(A[...,2]); return A
def skin(P): # head and legs
    A=fold(P); d=shank(A,FX,.115,0); d=np.minimum(d,shank(A,HX,.130,1)); h=head(A); h=smin(h,ear(A),.012); return np.minimum(d,h)
def body(P):
    A=fold(P); A2=A.copy(); f=fleece(A)+.012*lump(P.astype(F),6,2)
    # wool ends at the brow and above the knee
    q=headspace(A); hd,_,_=loft(q,[(0,0),(HL,0)],hup,hdn,hwd,2.25); edge=q[...,0]-.088+.35*np.abs(q[...,1]-.01)-.25*np.clip(-q[...,1],0,.2); f=smax(f,-smax(-edge,hd-.016,.018),.02); return np.minimum(f,skin(P))

def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
INFO=dict(ear=[.060-HEAD['back'],.045,.064,.132],cut=[-.03,.06,-.075,-.13],soft=.04,eye=[.365*HL-HEAD['back'],.0245,.0575,.0178])
def bind(P,n):
    A=fold(P); lf,lh=shank(A,FX,.115,0),shank(A,HX,.130,1); y,z=A[...,1],A[...,2]
    w=np.maximum(ss(.60,.40,y)*ss(.07,.0,lf)*(lf<=lh+.1),ss(.66,.42,y)*ss(.08,.0,lh)*(lh<lf))*np.where(y>.33,ss(.004,.05,z),1)
    q=headspace(P); t=q[...,0]/HL; f=fleece(A)+.012*lump(P,6,2); s=skin(P); wool=ss(.004,-.003,f-s)*ss(.30,.345,y); inh=(P[...,1]>.62)&(P[...,0]>.55)&(wool<.5)
    hoofy=ss(.055,.046,y+(np.where(lf<lh,P[...,0]-FX-.024,P[...,0]-HX+.026))*-.30); muz=np.where(inh,ss(.80,.97,t),0)
    e=ear(A); hd=head(A); leafy=np.where((e<.004)&(hd>.006)&inh,1.,0); d=C*n[...,0]+S*n[...,1]; u=-S*n[...,0]+C*n[...,1]; inner=leafy*ss(.1,.6,d*.90-u*.42)
    dark=np.where(inh,np.maximum(ss(.010,.005,np.abs(np.hypot(q[...,0]-.955*HL,q[...,1]-.02)))*ss(.012,.018,z),ss(.004,.0015,np.abs(q[...,1]+.0200-.05*np.clip(t-.80,0,.2)))*ss(.78,.82,t)),0)
    lids=np.where(inh,ss(1.9,1.1,np.hypot((t-.365)/.06,(q[...,1]-.025)/.0135))*ss(.045,.055,z),0)
    return w,[wool,muz,hoofy,leafy,inner,np.maximum(dark,lids*.7)]
def show(p,P):
    m=lambda a,b,k:a*(1-k[:,None])+np.array(b)*k[:,None]; c=np.tile(np.array((.62,.56,.48)),(len(P),1)); c=m(c,(.50,.44,.34),p[0]); c=m(c,(.10,.06,.05),p[1]*.6); c=m(c,(.09,.075,.06),p[2]); c=m(c,(.55,.32,.26),p[4]*.7); return m(c,(.02,.012,.01),p[5])
