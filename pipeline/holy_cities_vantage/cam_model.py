# the model's frames and the camera (shared by the fit scripts)
import numpy as np
D2R=np.pi/180
# (October's basilica; since November 29, 2026 the island's stands 2.3 m north of it: frame.ts DOME_AXIS, README step 7)
FLOOR_Y=10.2; DOME=(-322.72,9.34); AXB=88.34; BAS=1.3
AX,AZ=np.sin(AXB*D2R),-np.cos(AXB*D2R)
F_=135.6; FWD=0.9; MID=14.6
def bas2site(u,y,w):
  t=(90-(AXB+BAS))*D2R; X=DOME[0]+u*np.cos(t)+w*np.sin(t); Z=DOME[1]-u*np.sin(t)+w*np.cos(t)
  return X*AX+Z*AZ, FLOOR_Y+y, -X*AZ+Z*AX
def site2world(a,y,s): return np.array([-s, y, a+150.0])
def bas2world(u,y,w): return site2world(*bas2site(u,y,w))
def colU(v): return F_+0.95+(FWD if abs(v)<MID else 0)
W,H=5568,3128; f0=7582.0; cx0=W/2
def axes(yaw,pitch,roll):
  Fw=np.array([np.sin(yaw*D2R)*np.cos(pitch*D2R), np.sin(pitch*D2R), -np.cos(yaw*D2R)*np.cos(pitch*D2R)])
  R=np.cross(Fw,[0,1,0]); R/=np.linalg.norm(R); U=np.cross(R,Fw)
  c,s=np.cos(roll*D2R),np.sin(roll*D2R); R2=c*R+s*U; U2=-s*R+c*U
  return Fw,R2,U2
def project(P,C,yaw,pitch,roll,cy,f=f0):
  Fw,R,U=axes(yaw,pitch,roll); d=np.atleast_2d(P)-C
  z=d@Fw; return np.c_[cx0+f*(d@R)/z, cy-f*(d@U)/z]
def engine(C,yaw,pitch,roll,cy,f=f0):
  Fw,R,U=axes(yaw,pitch,roll); d=Fw+((cy-H/2)/f)*U; d/=np.linalg.norm(d)
  Rp=R-(R@d)*d; Rp/=np.linalg.norm(Rp); rollE=np.degrees(np.arcsin(Rp[1]))
  return dict(position=C.round(3).tolist(), target=(C+100*d).round(3).tolist(), fov=round(2*np.degrees(np.arctan(H/2/f)),3), roll=round(float(rollE),3))
