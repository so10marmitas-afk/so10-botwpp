import json,math,gzip,re,unicodedata,os
A=json.load(open('end.json')); N=lambda s:re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFD',s or '').encode('ascii','ignore').decode().lower()).strip()
v=[r for r in A if r[0]=='RUA VERSO']; print('RUA VERSO',sorted((r[1],round(r[4],5),round(r[3],5)) for r in v)[:40])
loja=[r for r in v if re.match(r'^29\b',str(r[1]))] or v; la=sum(r[4] for r in loja)/len(loja); lo=sum(r[3] for r in loja)/len(loja); print('loja',la,lo,len(loja))
D=lambda y,x:math.hypot((y-la)*110574,(x-lo)*111320*math.cos(math.radians(la)))
S={}; far={}
for st,n,cep,x,y in A:
    m=D(y,x); k=N(st); q=re.match(r'\d+',str(n or ''))
    if not k: continue
    if m>5200: far[k]=min(far.get(k,1e9),m); continue
    if q and int(q[0])>0: S.setdefault(k,{}).setdefault(int(q[0]),[]).append((round(m),(x-lo)*111320*math.cos(math.radians(la)),(y-la)*110574))
O={}
Q=lambda l,p:l[min(len(l)-1,int(p*len(l)))]
for k,d in S.items():
    L=[]
    for n in d: L+=[(n,m) for m in d[n]]
    B={}
    for n,m in L: B.setdefault(n//100,[]).append(m)
    o=[]
    for b in sorted(B):
        P=B[b]; l=sorted(p[0] for p in P); mx=sorted(p[1] for p in P)[len(P)//2]; my=sorted(p[2] for p in P)[len(P)//2]; p=min(P,key=lambda p:abs(p[1]-mx)+abs(p[2]-my)); o+=[b,round(p[1]/10),round(p[2]/10),round((Q(l,.85)-Q(l,.15))/10)]
    O[k]=[1 if k in far and max(m[0] for _,m in L)<4300 else 0]+o
for k,m in far.items():
    if k not in O: O[k]=round(m/100)*100 # rua que so existe longe
b=gzip.compress(json.dumps(O,separators=(',',':')).encode(),9,mtime=0); open('/home/user/so10-botwpp/ruas.bin','wb').write(b); print('ruas',len(O),'KB',len(b)//1024, O['rua professor dario ribeiro'])
