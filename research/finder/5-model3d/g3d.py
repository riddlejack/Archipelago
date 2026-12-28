import sys,json,math,time,glob,os,numpy as np,cv2,torch,struct,io,trimesh
sys.path.insert(0,'/tmp/w/eg');sys.path.insert(0,'/tmp/w/ly')
from PIL import Image,ImageOps;Image.MAX_IMAGE_PIXELS=None
import embreex.rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
from get import ecef
import m3d
class Model(m3d.Model):
    # b3dm tiles in earth-centered coordinates, turned into east, north, up meters around (la, lo)
    def __init__(s,d,la,lo):
        L=json.load(open(d+'/leaves.json'));o=ecef(la,lo);a,b=math.radians(la),math.radians(lo);E=np.array([[-math.sin(b),math.cos(b),0],[-math.sin(a)*math.cos(b),-math.sin(a)*math.sin(b),math.cos(a)],[math.cos(a)*math.cos(b),math.cos(a)*math.sin(b),math.sin(a)]])
        s.v,s.t,s.i,s.tx,s.im=[],[],[],[],[];n=0
        for k,(u,T) in enumerate(L):
            f=f'{d}/{k}.b3dm'
            if not os.path.exists(f):continue
            r=open(f,'rb').read();h=struct.unpack('<4sIIIIII',r[:28]);j=28;ft=json.loads(r[j:j+h[3]] or b'{}');c=np.array(ft.get('RTC_CENTER',[0,0,0]),float);g=r[j+sum(h[3:]):]
            cl=struct.unpack('<I',g[12:16])[0];x=json.loads(g[20:20+cl]);assert x['asset']['version']==1.0;D=g[20+cl:];c=c+np.array(x['extensions']['CESIUM_RTC']['center'])
            def acc(a):
                a=x['accessors'][a];b=x['bufferViews'][a['bufferView']];w={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']];return np.frombuffer(D,{5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']],a['count']*w,b['byteOffset']+a['byteOffset']).reshape(-1,w)
            def tex(mt):
                q=x['images'][x['textures'][x['materials'][mt]['values']['diffuse']]['source']]['extensions']['KHR_binary_glTF']['bufferView'];b=x['bufferViews'][q];return np.asarray(Image.open(io.BytesIO(D[b['byteOffset']:b['byteOffset']+b['byteLength']])).convert('RGB'))
            for m in x['meshes'].values():
                for p in m['primitives']:
                    v=acc(p['attributes']['POSITION']).astype(float)+c;v=(np.c_[v,np.ones(len(v))]@np.array(T).T)[:,:3];v=(v-o)@E.T;uv=acc(p['attributes']['TEXCOORD_0']).copy();uv[:,1]=1-uv[:,1];fi=np.int32(acc(p['indices']).reshape(-1,3))+n;n+=len(v)
                    s.v.append(np.float32(v));s.t.append(np.float32(uv));s.i.append(np.c_[fi,fi]);s.tx.append(np.full(len(fi),len(s.im),np.int32));s.im.append(tex(p['material']))
        s.v,s.t,s.i,s.tx=map(np.concatenate,(s.v,s.t,s.i,s.tx));s.sc=rs.EmbreeScene();s.g=TriangleMesh(s.sc,s.v,s.i[:,:3].copy())
def photo(im,f35):
    # sets the lens for m3d: 960 pixels wide equivalent
    w,h=im.size;m3d.F=f35/35.3*max(w,h)/w*960;m3d.PX=(480,480*h/w);m3d.DC=np.zeros(5);W=600 if h>=w else 800;return np.asarray(im.resize((W,round(W*h/w/16)*16),Image.LANCZOS))
