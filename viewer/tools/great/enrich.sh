#!/bin/bash
# enrich.sh [GREAT] : raw articles, sizes and photographs that lie in GREAT (/home/user/great) into the bench's site records. Fetching is GREAT/reader/fetch.py's work, at one question in 3.3 s.
G=${1:-/home/user/great}; cd "$(dirname "$0")/../.." || exit 1
[ -f $G/reader/sizes2.json ] && cp $G/reader/sizes2.json $G/articles/sizes.json
python3 - $G <<'P'
import glob,os,struct,sys
from PIL import Image
G=sys.argv[1]; os.makedirs(G+'/reader/px',exist_ok=True)
for f in glob.glob(G+'/photos/*.jpg')+glob.glob(G+'/thumbs/*.jpg'):
    o=f"{G}/reader/px/{os.path.basename(f)[:-4]}.bin"
    if os.path.exists(o): continue
    try: i=Image.open(f).convert('RGB')
    except Exception: continue
    i.thumbnail((330,330) if i.width>=i.height else (330,440)); i=i.convert('RGBA'); open(o,'wb').write(struct.pack('<II',*i.size)+i.tobytes())
P
npx esbuild tools/great/enrich.ts --bundle --platform=node --format=esm --log-level=error --outfile=$G/reader/enrich.mjs && node $G/reader/enrich.mjs $G/sites $G/articles $G/reader/px
