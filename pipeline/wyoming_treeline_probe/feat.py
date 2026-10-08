import numpy as np, sys, pickle, time
sys.path.insert(0,'.')
from pipeline import wyoming_creek as wc
t=time.time()
T,_=wc.crown_table(log=lambda *a: None)
pickle.dump(T,open(sys.argv[1]+'/crowns.pkl','wb'))
print(len(T['east']),'crowns',time.time()-t,'s')
