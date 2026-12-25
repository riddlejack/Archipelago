"""A horse, modelled as one skin over bone and muscle and measured against photos of standing ones. x runs forward, y up, z to the side; the unit is its height at the shoulder. `python bake.py horse` makes its file."""
import numpy as np
from sdf import *
LEN=1.06; X=lambda q:(q-.5)*LEN; D=np.pi/180
NECK=dict(x=X(.84)-.02,y=.785,len=.58,a0=36*D,a1=56*D); HEAD=dict(len=.405,a=-46*D,back=.075)
def arc(L,a,b,t):
    d=b-a;q=a+d*t; return L*(np.sin(q)-np.sin(a))/d,-L*(np.cos(q)-np.cos(a))/d,q
def neck_axis(n=14):
    t=np.linspace(0,1,n);x,y,_=arc(NECK['len'],NECK['a0'],NECK['a1'],t); return np.stack([NECK['x']+x,NECK['y']+y],1)
PX,PY=neck_axis()[-1]
ha=HEAD['a'];C,S=np.cos(ha),np.sin(ha)
def H(al,up,z=0.): # a place in the head: along it from the back of the skull, and up from its line
    a=al-HEAD['back']; return (PX+C*a-S*up,PY+S*a+C*up,z)
def headspace(P):
    dx,dy=P[...,0]-PX,P[...,1]-PY; return np.stack([C*dx+S*dy+HEAD['back'],-S*dx+C*dy,P[...,2]],-1)
FX,HX=X(.79),X(.15)
top=lut([(0,.80),(.03,.865),(.08,.93),(.16,.975),(.26,.99),(.36,.978),(.47,.957),(.58,.955),(.68,.975),(.77,.998),(.85,.985),(.92,.93),(1,.80)])
low=lut([(0,.70),(.05,.63),(.14,.60),(.24,.60),(.34,.585),(.45,.555),(.58,.535),(.70,.527),(.80,.53),(.88,.56),(.95,.62),(1,.70)])
wid=lut([(0,.03),(.04,.085),(.12,.135),(.24,.150),(.36,.160),(.48,.178),(.60,.176),(.72,.155),(.82,.130),(.92,.105),(1,.05)])
def torso(P): return trunk(P,LEN,top,low,wid,.44,2.1)
def leg_fore(P,s):
    q=P.copy(); q[...,2]=q[...,2]*s; x=FX; z=.088
    d=cone(q,(x-.012,.70,.085),(x+.000,.470,z-.002),.092,.045,.74)
    d=smin(d,cone(q,(x+.030,.60,.092),(x+.018,.42,z),.040,.026,.9),.025)      # extensor along the front
    d=smin(d,cone(q,(x-.052,.62,.080),(x-.018,.43,z),.034,.020,.9),.022)      # flexors behind
    d=smin(d,cone(q,(x-.085,.645,.088),(x-.060,.61,.086),.022,.018),.025)     # point of the elbow
    d=smin(d,cone(q,(x+.003,.47,z),(x+.006,.37,z),.040,.032,.86),.03)
    d=smin(d,ell(q,(x+.008,.330,z),(.033,.045,.031)),.018)                     # knee
    d=smin(d,cone(q,(x-.026,.345,z),(x-.026,.325,z),.012,.010),.012)          # the bone behind it
    d=smin(d,cone(q,(x+.006,.31,z),(x+.004,.135,z),.0215,.0185,.95),.014)     # cannon
    d=smin(d,cone(q,(x-.020,.31,z),(x-.020,.135,z),.0105,.0105,.85),.007)     # tendon, a groove before it
    d=smin(d,ell(q,(x-.003,.112,z),(.0275,.026,.0265)),.012); d=smin(d,ball(q,(x-.023,.106,z),.0135),.010)
    d=smin(d,cone(q,(x+.002,.10,z),(x+.026,.052,z),.0205,.0225),.010)
    return smin(d,hoof(q,x+.030,z),.003)
def hoof(q,x,z,lean=.62):
    # a cone cut slantwise at the hairline and flat at the ground
    h=np.clip(q[...,1],0,.06); cx=x+.004+(.03-h)*lean*.55; r=.040-h*.20; dx,dz=(q[...,0]-cx),(q[...,2]-z)*1.02
    d=np.sqrt(dx*dx+dz*dz)-r; topc=(q[...,1]-.050+(q[...,0]-x)*-.42)*.9; return smax(smax(d,topc,.004),-(q[...,1]-.001),.003)
def leg_hind(P,s):
    q=P.copy(); q[...,2]=q[...,2]*s; x=HX; z=.098
    d=cone(q,(x+.045,.80,.070),(x+.035,.62,.095),.135,.088,.62)                # thigh
    d=smin(d,cone(q,(x-.070,.84,.062),(x-.045,.56,.088),.070,.040,.72),.035)  # the long muscle behind it
    d=smin(d,ell(q,(x+.088,.615,.118),(.045,.050,.034)),.045)                 # stifle
    d=smin(d,cone(q,(x+.045,.60,.104),(x-.050,.445,z),.066,.035,.72),.04)     # gaskin
    d=smin(d,cone(q,(x-.045,.57,.094),(x-.115,.425,z),.030,.0125,.7),.022)    # the tendon to the point of the hock
    d=smin(d,cone(q,(x-.115,.430,z),(x-.102,.385,z),.0165,.018,.85),.014)     # point of the hock
    d=smin(d,ell(q,(x-.074,.395,z),(.034,.046,.031),-.25),.018); d=smin(d,cone(q,(x-.098,.38,z),(x-.082,.30,z),.0185,.014,.9),.014)
    d=smin(d,cone(q,(x-.070,.36,z),(x-.053,.14,z),.0245,.0200,.92),.016)      # cannon
    d=smin(d,cone(q,(x-.098,.33,z),(x-.079,.14,z),.0110,.0110,.85),.007)
    d=smin(d,ell(q,(x-.056,.116,z),(.0285,.027,.0270)),.012); d=smin(d,ball(q,(x-.077,.109,z),.0140),.010)
    d=smin(d,cone(q,(x-.050,.104,z),(x-.028,.054,z),.0210,.0230),.010)
    return smin(d,hoof(q,x-.025,z,.52),.003)
nup=lut([(0,.200),(.15,.176),(.35,.148),(.6,.118),(.8,.092),(1,.060)]); ndn=lut([(0,.240),(.15,.205),(.35,.158),(.6,.126),(.8,.108),(1,.090)]); nwd=lut([(0,.125),(.15,.112),(.35,.088),(.6,.070),(.8,.061),(1,.052)])
hup=lut([(0,.028),(.06,.052),(.16,.066),(.30,.066),(.42,.056),(.56,.046),(.70,.040),(.84,.036),(.94,.032),(1,.012)])
hdn=lut([(0,.050),(.08,.095),(.18,.118),(.28,.118),(.38,.098),(.48,.072),(.60,.053),(.72,.045),(.84,.044),(.94,.038),(1,.012)])
hwd=lut([(0,.040),(.08,.056),(.18,.064),(.30,.066),(.40,.058),(.52,.045),(.66,.036),(.80,.034),(.90,.0375),(.96,.034),(1,.014)])
HL=HEAD['len']
def head(P):
    q=headspace(P); z=np.abs(q[...,2]); q=np.stack([q[...,0],q[...,1],z],-1)
    d,_,_=loft(q,[(0,0),(HL,0)],hup,hdn,hwd,2.35)
    A=lambda t,u,w:(t*HL,u,w)
    d=smin(d,ell(q,A(.235,-.040,.036),(.080,.072,.036)),.022)                 # cheek
    d=smin(d,cone(q,A(.36,.006,.052),A(.62,-.004,.034),.0085,.0050),.010)     # the crest of the face
    d=smin(d,cone(q,A(.25,.047,.052),A(.39,.043,.050),.0165,.0120),.016)      # brow over the eye
    d=smin(d,cone(q,A(.44,.040,.014),A(.80,.031,.011),.016,.013),.018)        # bone of the nose
    d=smax(d,-cone(q,A(.44,.012,.066),A(.66,.012,.052),.0125,.0095),.018)     # hollow beside it
    d=smax(d,-ell(q,A(.150,.030,.070),(.024,.020,.014)),.016)                 # hollow over the eye
    # the eye: lids round a ball that is put in afterwards
    e=A(.335,.0255,.0565); d=smax(d,-ell(q,e,(.0190,.0125,.0125)),.005)
    d=smin(d,cone(q,A(.283,.0275,.0605),A(.340,.0405,.0600),.0052,.0058),.005); d=smin(d,cone(q,A(.340,.0405,.0600),A(.386,.0225,.0535),.0058,.0042),.005)
    d=smin(d,cone(q,A(.283,.0275,.0605),A(.335,.0135,.0620),.0042,.0040),.005); d=smin(d,cone(q,A(.335,.0135,.0620),A(.386,.0225,.0535),.0040,.0040),.005)
    # muzzle: nostril, its rim, lips, chin
    d=smin(d,ell(q,A(.905,.006,.026),(.034,.027,.0145)),.012); d=smin(d,ell(q,A(.955,-.016,.008),(.024,.026,.028)),.014)
    d=smin(d,ell(q,A(.885,-.046,.0),(.026,.0155,.021)),.012)
    n0,n1,n2=A(.878,.022,.0385),A(.915,.0165,.0405),A(.942,.001,.0350)
    d=smin(d,cone(q,A(.862,.028,.034),A(.925,.027,.034),.0050,.0062),.006); d=smin(d,cone(q,A(.925,.027,.034),A(.965,.004,.030),.0062,.0052),.006)
    d=smax(d,-cone(q,n0,n1,.0030,.0088),.0035); d=smax(d,-cone(q,n1,n2,.0088,.0080),.0035)
    m=smax(np.abs(q[...,1]+.0275-.006*np.clip((q[...,0]/HL-.80)/.2,0,1))-.0006,-(q[...,0]-.835*HL),.004); m=smax(m,-(q[...,2]-.018)*.0-1,.001); d=smax(d,-smax(m,-(d+.009),.003),.006)
    # jaw bars and the groove between them
    d=smax(d,-cone(q,A(.36,-.135,0),A(.70,-.066,0),.034,.016),.012)
    return d
def ear(P):
    q=headspace(P).copy(); q[...,2]=np.abs(q[...,2])
    b=np.array([.045,.050,.034]); tip=b+np.array([-.012,.112,.012]); u=(tip-b)/np.linalg.norm(tip-b); t=np.clip((q-b)@u/np.linalg.norm(tip-b),0,1)
    face=np.array([.86,.10,.50]); face-=u*(face@u); face/=np.linalg.norm(face); side=np.cross(face,u)
    w=np.interp(t,[0,.25,.5,.75,1],[.019,.0265,.0255,.0165,.002]); v=q-(b+t[...,None]*(tip-b)); a=v@side; c=v@face; e=(q-b)@u; over=np.maximum(np.maximum(-e,e-np.linalg.norm(tip-b)),0)
    r=np.sqrt(a*a+(c*1.15)**2)
    out=np.sqrt(np.maximum(r-w,0)**2+over**2)+np.minimum(r-w,0); cut=np.sqrt(a*a+((c-w*.62)*1.0)**2)-w*np.interp(t,[0,.12,.3,1],[.0,.70,.98,.9])
    return smax(out,-(cut+.003),.003)
def body(P):
    P=P.astype(F); A=P.copy(); A[...,2]=np.abs(A[...,2])
    d=torso(A)
    # what lies under the skin
    d=smin(d,ell(A,(-.375,.855,.060),(.150,.115,.088),.12),.05)                # croup
    d=smin(d,cone(A,(-.250,.915,.085),(-.215,.875,.108),.036,.034),.075)       # point of the hip
    d=smin(d,ell(A,(-.505,.775,.050),(.050,.090,.046)),.04)                    # buttock
    d=smin(d,cone(A,(.225,.920,.052),(.375,.690,.098),.055,.072,.62),.05)      # shoulder blade
    d=smin(d,ell(A,(.225,.690,.108),(.090,.070,.044),.5),.04)                  # triceps
    d=smin(d,cone(A,(.395,.720,.080),(.360,.640,.090),.060,.058,.8),.04)       # point of the shoulder
    d=smin(d,ell(A,(.425,.675,.045),(.062,.095,.055)),.06)                    # breast
    d=smin(d,cone(A,(-.02,.612,.040),(.38,.585,.040),.055,.058),.07)            # girth
    n=ring(A,NECK['x'],NECK['y'],NECK['a0'],NECK['a1'],NECK['len'],nup,ndn,nwd,2.1); d=smin(d,n,.055)
    d=smin(d,cone(A,(.415,.80,.060),(PX-.055,PY-.105,.042),.050,.026,.8),.035) # the long muscle down the neck
    lf=leg_fore(A,1); lh=leg_hind(A,1); d=smin(d,lf,.040); d=smin(d,lh,.042)
    d=smax(d,-ell(A,(-.170,.700,.172),(.050,.085,.020),-.5),.05)               # hollow of the flank
    d=smax(d,-cone(A,(.120,.80,.191),(.165,.62,.186),.016,.014),.045)           # behind the shoulder
    d=smax(d,-cone(A,(.44,.775,.128),(PX-.10,PY-.165,.088),.012,.006),.035)     # the vein's furrow
    h=head(A); d=smin(d,h,.034)
    d=smin(d,ear(A),.010)
    return smin(d,cone(A,(-.490,.868,0),(-.548,.775,0),.034,.020),.035)          # dock

def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
# where the head parts from the neck: a line from the poll down behind the jaw, from the neck's end
INFO=dict(ear=[.045-HEAD['back'],.050,.034,.113],cut=[-.015,.05,-.085,-.16],soft=.045,eye=[.335*HL-HEAD['back'],.0255,.0475,.0165])
def bind(P,n):
    A=P.copy(); A[...,2]=np.abs(A[...,2]); lf,lh=leg_fore(A,1),leg_hind(A,1); y,z=A[...,1],A[...,2]
    w=np.maximum(ss(.70,.53,y)*ss(.07,.0,lf)*(lf<=lh+.1),ss(.86,.60,y)*ss(.08,.0,lh)*(lh<lf))*np.where(y>.50,ss(.004,.05,z),1)
    q=headspace(P); t=q[...,0]/HL; inh=(t>-.1)&(P[...,1]>.9)&(P[...,0]>.62)
    hoofy=np.where(y<.085,ss(.012,-.004,np.minimum(hoof(A,FX+.030,.088),hoof(A,HX-.025,.098,.52))),0)
    points=np.maximum(np.where(lf<lh,ss(.42,.28,y),ss(.46,.34,y)),0); muz=np.where(inh,ss(.74,.95,t),0)
    e=ear(A); hd=head(A); leafy=np.where((e<.004)&(hd>.006)&inh,1.,0)
    face=np.array([.86,.10,.50]); d=C*n[...,0]+S*n[...,1]; u=-S*n[...,0]+C*n[...,1]; inner=leafy*ss(.1,.6,d*face[0]+u*face[1]+np.abs(n[...,2])*0+np.sign(P[...,2])*n[...,2]*face[2])
    dark=np.where(inh,np.maximum(ss(.55,.2,np.hypot((t-.915)*1.0/.05,(q[...,1]-.013)/.016)/1.6)*ss(.022,.034,z),ss(.004,.0015,np.abs(q[...,1]+.0275-.006*np.clip((t-.8)/.2,0,1)))*ss(.82,.85,t)),0)
    lids=np.where(inh,ss(1.9,1.1,np.hypot((t-.335)/.05,(q[...,1]-.0265)/.0135))*ss(.035,.045,z),0)
    return w,[points,muz,hoofy,leafy,inner,np.maximum(dark,lids*.8)]
def show(p,P):
    m=lambda a,b,k:a*(1-k[:,None])+np.array(b)*k[:,None]; c=np.tile(np.array((.17,.075,.036)),(len(P),1)); c=m(c,(.02,.014,.011),p[0]); c=m(c,(.03,.022,.02),p[1]); c=m(c,(.09,.075,.06),p[2]); c=m(c,(.12,.08,.06),p[4]*.7); return m(c,(.008,.006,.006),p[5])
