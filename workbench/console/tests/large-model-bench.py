# SPDX-License-Identifier: GPL-3.0-only
# Run from workbench/console, with two native tool paths and a fresh output folder.
from pathlib import Path
import sys,time,subprocess as sp,json,struct,tempfile
old,new,folder=sys.argv[1:]
def peak(p):
 if sys.platform!='win32':return None
 import ctypes as c
 a=(c.c_size_t*16)()
 a[0]=c.sizeof(a)
 if c.windll.psapi.GetProcessMemoryInfo(c.c_void_p(int(p._handle)),c.byref(a),c.sizeof(a)):
  return round(a[1]/2**20,1)
def test():
 with tempfile.TemporaryDirectory(dir=folder) as tmp:
  root=Path(tmp);obj=root/'source.obj';out=root/'out.glb';cfg=root/'config.json'
  cfg.write_text(json.dumps(dict(obj=str(obj),out=str(out),attachments=[],upAxis="z")))
  for n,size in [(2,128*2**20-1),(2,128*2**20),(2,128*2**20+1),(999999,0),(1000000,0),(1000001,0)]:
   with obj.open('wb') as f:
    f.write(b'v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 0 1\no Left\nusemtl A\ns 1\nf 1/1 2/2 3/3\no Right\nusemtl B\ns 1\n')
    f.write(b'f 1/1 2/2 3/3\n'*(n-1))
    pad=size-f.tell()
    if pad>0:f.write((b'#'+b' '*4094+b'\n')*(pad//4096)+b'#'*(pad%4096))
   for exe in (old,new):
    out.unlink(missing_ok=True)
    t=time.perf_counter()
    p=sp.Popen([exe,'obj-import',cfg],stdout=sp.PIPE,stderr=sp.PIPE)
    stdout,err=p.communicate(timeout=180)
    print(dict(before=exe==old,faces=n,bytes=obj.stat().st_size,ms=round((time.perf_counter()-t)*1000),peakMiB=peak(p),status=p.returncode,reason=err.decode('utf8','replace')[:110]),flush=True)
    if p.returncode:
     assert exe==old and n>1000000
     continue
    with out.open('rb') as glb:
     glb.seek(12);length=struct.unpack('<I',glb.read(4))[0];glb.seek(20);d=json.loads(glb.read(length))
    parts=[p for m in d['meshes'] for p in m['primitives']]
    assert len(parts)==2 and len({p['material'] for p in parts})==2
    assert all('TEXCOORD_0' in p['attributes'] for p in parts)
    assert sum(d['accessors'][p['indices']]['count'] for p in parts)==3*n
if __name__=='__main__':test()
