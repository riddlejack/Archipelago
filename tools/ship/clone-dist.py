# A build's dist/ as APFS clones of site/public (November 5, 2026). Astro copies every file of site/public into dist/
# byte for byte, so each review build cost about 14 GB of real disk (the islands' data, the renditions, the films),
# and with several agents building at once the disk filled (4.8 GB free at 22:00). Every file of dist/ that is the
# same file as its namesake in site/public (same size, same first and last 64 KB: Astro copies public/ as it is) is
# replaced by a clone of it, which shares its blocks, so a build costs only what the build itself made. Files under
# 64 KB, links and anything Astro or stage-renditions changed are left alone.
# usage: python3 -I clone-dist.py <site/public> <site/dist>
import ctypes
import os
import sys

src, dst = sys.argv[1], sys.argv[2]
libc = ctypes.CDLL('libc.dylib', use_errno=True)
clonefile = libc.clonefile
clonefile.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32]
EDGE = 65536


def same(a, b, size):
    with open(a, 'rb') as x, open(b, 'rb') as y:
        if x.read(EDGE) != y.read(EDGE):
            return False
        if size > 2 * EDGE:
            x.seek(-EDGE, 2)
            y.seek(-EDGE, 2)
            return x.read() == y.read()
        return True


saved = files = 0
for root, _dirs, names in os.walk(dst):
    rel = os.path.relpath(root, dst)
    for name in names:
        d = os.path.join(root, name)
        s = os.path.normpath(os.path.join(src, rel, name))
        try:
            if os.path.islink(d) or os.path.islink(s):
                continue
            sd, ss = os.stat(d), os.stat(s)
        except FileNotFoundError:
            continue
        if sd.st_size != ss.st_size or sd.st_size < EDGE or not same(d, s, sd.st_size):
            continue
        tmp = d + '.clone-dist'
        if clonefile(s.encode(), tmp.encode(), 0) != 0:
            continue
        os.replace(tmp, d)
        saved += sd.st_size
        files += 1
print(f'clone-dist: {files} files of dist/ now clones of site/public, {saved / 1e9:.1f} GB not copied')
