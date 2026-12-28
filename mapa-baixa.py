import sys,re,time,json,urllib.request as u,io; sys.path.insert(0,'py')
from concurrent.futures import ThreadPoolExecutor as T
import pyarrow.parquet as pq, pyarrow as pa
B='https://overturemaps-us-west-2.s3.amazonaws.com/'; R='release/2026-12-16.0/'; X0,X1,Y0,Y1=-46.75,-46.55,-23.56,-23.40
class H(io.RawIOBase):
    def __init__(s,k,n): s.k,s.n,s.p=k,n,0
    def seekable(s): return True
    def readable(s): return True
    def tell(s): return s.p
    def seek(s,o,w=0): s.p=o if w==0 else (s.p if w==1 else s.n)+o; return s.p
    def read(s,z=-1):
        if z<0: z=s.n-s.p
        if z==0: return b''
        for t in range(4):
            try: d=u.urlopen(u.Request(B+s.k,headers={'Range':f'bytes={s.p}-{min(s.n,s.p+z)-1}'}),timeout=40).read(); break
            except Exception:
                if t==3: raise
                time.sleep(1)
        s.p+=len(d); return d
def ls(p):
    o,t=[], ''
    while True:
        x=u.urlopen(B+'?list-type=2&prefix='+R+p+t).read().decode(); o+=[(k,int(n)) for k,n in re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)',x)]
        m=re.search(r'<NextContinuationToken>([^<]+)',x)
        if not m: return [i for i in o if i[0].endswith('parquet')]
        import urllib.parse as q; t='&continuation-token='+q.quote(m[1])
def hit(f):
    p=pq.ParquetFile(pa.PythonFile(H(*f),mode='r')); m=p.metadata; n={m.schema.column(i).path:i for i in range(m.num_columns)}; o=[]
    for g in range(m.num_row_groups):
        r=m.row_group(g); s=lambda c:r.column(n[c]).statistics
        if s('bbox.xmin').min<=X1 and s('bbox.xmax').max>=X0 and s('bbox.ymin').min<=Y1 and s('bbox.ymax').max>=Y0: o.append(g)
    return f,o,p
for th,cols in (('theme=addresses/type=address/',['country','street','number','postcode','bbox']),):
    t=time.time(); fs=ls(th); print(th,len(fs),'arquivos',round(sum(n for _,n in fs)/1e9,1),'GB')
    with T(16) as e: H1=[h for h in e.map(hit,fs) if h[1]]
    print('grupos',[(h[0][0][-30:],len(h[1])) for h in H1],round(time.time()-t),'s')
    json.dump([(h[0],h[1]) for h in H1],open('hits.json','w'))
    def rd(a):
        p=hit(a[0])[2]; tb=p.read_row_group(a[1],columns=cols).to_pylist(); return [(r['street'],r['number'],r['postcode'],r['bbox']['xmin'],r['bbox']['ymin']) for r in tb if X0<=r['bbox']['xmin']<=X1 and Y0<=r['bbox']['ymin']<=Y1]
    A=[]; J=[(h[0],g) for h in H1 for g in h[1]][:40]
    with T(8) as e:
        for r in e.map(rd,J): A+=r
    json.dump(A,open('end.json','w')); print('enderecos',len(A),round(time.time()-t),'s')
    for w in('verso','rio ribeiro'): 
        d={}
        for r in A:
            if w in (r[0] or '').lower(): d.setdefault(r[0],[]).append(r)
        for k,v in d.items(): print(k,len(v),v[0][2],round(sum(x[4] for x in v)/len(v),5),round(sum(x[3] for x in v)/len(v),5))
