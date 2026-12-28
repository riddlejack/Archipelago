# Packs this folder's code and the lists into one Colab notebook: python colab.py LIST.parquet BENCH.parquet KEEPOUT.json OUT.ipynb
# The lists hold exact places, so the notebook belongs into the owner's Drive, not into the repository.
import sys,io,os,json,base64,tarfile,numpy as np,pandas as pd
lst,ben,keep,out=sys.argv[1:5]; here=os.path.dirname(os.path.abspath(__file__)); d=pd.read_parquet(lst); b=pd.read_parquet(ben)
k=np.array(json.load(open(keep))); near=np.zeros(len(d),bool)
for la,lo in k: near|=np.hypot((d.lat-la)*111195,(d.lon-lo)*111195*np.cos(np.radians(la)))<2200
box=(d.lat.between(47.8,48.76)&d.lon.between(-4.8,-3.4))|(d.lat.between(44,45.2)&d.lon.between(5.8,7.7))             # test areas of the exact-angle work
print(len(d),'pictures; dropped near the sealed test',near.sum(),'in the two boxes',box.sum()); d=d[~near&~box]
assert not d.id.isin(b.id).any() and pd.to_datetime(d.dt).dt.year.max()<2026 and np.hypot(d.lat.values[:,None]-b.lat.values,(d.lon.values[:,None]-b.lon.values)*.7).min()>.02,'test pictures too near'
f=io.BytesIO()
with tarfile.open(fileobj=f,mode='w:xz') as t:
    for n in 'net view train world hills ov pictures prep evaluate run'.split(): t.add(f'{here}/{n}.py',f'code/{n}.py')
    for n,q in (('list.parquet',d[['id','lat','lon','az','acc','tx','ty','license','a1']]),('bench/b.parquet',b)): g=io.BytesIO(); q.to_parquet(g,index=False,compression='zstd'); i=tarfile.TarInfo(n); i.size=len(g.getvalue()); g.seek(0); t.addfile(i,g)
z=base64.b64encode(f.getvalue()).decode(); print('packed',len(z)/1e6,'MB')
md=lambda s: dict(cell_type='markdown',metadata={},source=s); code=lambda s,**m: dict(cell_type='code',metadata=m,source=s,execution_count=None,outputs=[])
cells=[md(f'''# Train our own photo locator
Press **Runtime > Run all** and allow Google Drive once. Everything else happens by itself: it fetches {len(d):,} open street pictures and their maps, trains while they arrive, tests itself on 157 pictures from places it never saw, and gives the machine back.

- As it stands this is the **small trial**: training stops by itself after `HOURS` (0.75) at the latest, plus about a quarter of an hour round it. An L4 costs between 1.7 and 4.8 units an hour by published rates (the true one: Runtime > View resources), so the trial costs 2 to 5 units.
- **The full run is worth its units only if the trial's last table says:** middle error under 25 m and at least 8% within 5 m over all 157, direction unknown. A network that learned nothing gives 33 m and 1%.
- If it is cut off, press Run all again: it goes on from the last save in Drive, in the folder `photo-locator` (a save every ten minutes).
- To compare: OrienterNet's public weights reach 20 m in the middle and 23% within 5 m on the same 157 pictures. Guessing gives 33 m and 1%.'''),
code('''NAME  = "small"         # a new name starts a new run
STEPS = 5000            # the whole length; don't change it within a run. The small trial: 5000. The full run, only if the trial passes: NAME "full", STEPS 30000, HOURS 4
HOURS = 0.75            # hard limit for this sitting, training only; getting ready and the test at the end add about a quarter of an hour
MORE  = "--batch 32 --places 32"   # add --tune 4 to let the encoder's last blocks learn too
GIVE_BACK = True        # end the machine when done, so that no units run on''',cellView='form'),
code('''import os
try:
    from google.colab import drive; drive.mount("/content/drive"); OUT="/content/drive/MyDrive/photo-locator"
except Exception as e: OUT="/content/photo-locator-out"; print("No Drive, results stay on this machine:",OUT,e)
os.makedirs(OUT,exist_ok=True); os.makedirs("/content/w",exist_ok=True)
!pip -q install pmtiles mapbox-vector-tile numba opencv-python-headless transformers pyarrow pandas'''),
code(f'''#@title The code and the lists
import base64,io,tarfile
tarfile.open(fileobj=io.BytesIO(base64.b64decode("{z}"))).extractall("/content/w",filter="data"); print(os.listdir("/content/w"))''',cellView='form'),
code('''!cd /content/w && python code/run.py {NAME} list.parquet {OUT} --steps {STEPS} --hours {HOURS} {MORE}'''),
code('''print(os.listdir(OUT))
if GIVE_BACK and "drive" in OUT:
    drive.flush_and_unmount()
    from google.colab import runtime; runtime.unassign()''')]
json.dump(dict(cells=cells,metadata=dict(accelerator='GPU',colab=dict(gpuType='L4',machine_shape='hm',provenance=[],name=os.path.basename(out)),kernelspec=dict(name='python3',display_name='Python 3'),language_info=dict(name='python')),nbformat=4,nbformat_minor=0),open(out,'w')); print(out,os.path.getsize(out)/1e6,'MB')
