import numpy as np,sys,pandas as pd
n=len(pd.read_parquet(sys.argv[1]))*int(sys.argv[3]); o=sys.argv[2]
np.lib.format.open_memmap(o+'.npy',mode='w+',dtype=np.float16,shape=(n,896,768)); np.lib.format.open_memmap(o+'_m.npy',mode='w+',dtype=np.uint8,shape=(n,28,32)); np.lib.format.open_memmap(o+'_y.npy',mode='w+',dtype=np.float32,shape=(n,4)); print(n)
