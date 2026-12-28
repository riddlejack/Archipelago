# las.py NAME CC : only the laser sheet
import sys,pickle,numpy as np
sys.path.insert(0,'/home/user/Archipelago')
from photocopy import evidence as E
from photocopy.geo import Frame
n,cc=sys.argv[1:3];r=pickle.load(open(n+'.pkl','rb'));h=r['half']+60;g=E.Grid(h,int(2*h/.6));s=E._scan(Frame(*r['at']),cc,g)
if s: top=np.where(np.isfinite(s[1].surface),s[1].surface,s[1].ground);np.savez_compressed(n+'.laser.npz',top=top.astype(np.float32),ground=s[1].ground.astype(np.float32),half=h,name=s[0]);print(n,s[0])
