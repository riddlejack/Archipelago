# The whole run on a rented graphics card (see colab.py): test pictures first, then training while the rest still arrives, then the test. Goes on where it stopped.
# python run.py NAME LIST OUT --steps 30000 --hours 3 [more for train.py]
import sys,os,subprocess,shutil,time
name,lst,out=sys.argv[1:4]; more=sys.argv[4:]; here=os.path.dirname(os.path.abspath(__file__)); n=os.cpu_count() or 2; py=lambda f,*a: [sys.executable,'-u',f'{here}/{f}',*map(str,a)]; os.makedirs(out,exist_ok=True); env=dict(os.environ,TF_CPP_MIN_LOG_LEVEL='3',HF_HUB_DISABLE_PROGRESS_BARS='1')
def shown(cmd,log):
    p=subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,env=env)
    for l in p.stdout:
        print(l,end='',flush=True)
        with open(f'{out}/{log}','a') as f: f.write(l)
    return p.wait()
print(n,'processor threads;',subprocess.run('nvidia-smi --query-gpu=name,memory.total --format=csv,noheader',shell=True,capture_output=True,text=True).stdout.strip() or 'no graphics card')
if shown(py('prep.py','bench/b.parquet',8,max(2,n-1)),f'{name}.log'): sys.exit('the test pictures could not be prepared')
bg=subprocess.Popen(py('prep.py',lst,12,max(1,n//3)),stdout=open('prep.log','a'),stderr=subprocess.STDOUT,env=env)       # its messages: prep.log
try:
    for k in range(3):                    # a failed start takes the last saved state again
        if not (r:=shown(py('train.py',name,lst,'--out',out,'--test','bench/b.parquet','--threads',max(2,n-1),*more),f'{name}.log')): break
        time.sleep(5)
finally: bg.terminate()
if r: sys.exit('training failed, see the lines above')
for far in ([],['--far']): shown(py('evaluate.py',f'{out}/{name}.pt','bench/b.parquet',*far,*os.environ.get('JUDGE','').split()),f'{name}.log')
for f in (f'{name}.json',f'{name}-far.json'): os.path.exists('bench/'+f) and shutil.copy('bench/'+f,out)
