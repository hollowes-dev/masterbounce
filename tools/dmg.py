import lzma,struct,zlib,plistlib,subprocess,os,shutil,sys,uuid
src='/tmp/b/out/Master Bounce-darwin-x64/Master Bounce.app';root='/tmp/b/root';iso='/tmp/b/mb.iso';out='/home/claude/Master-Bounce.dmg'
shutil.rmtree(root,ignore_errors=True);os.makedirs(root);subprocess.check_call(['cp','-a',src,root+'/']);os.symlink('/Applications',root+'/Applications')
if os.path.exists(iso):os.remove(iso)
subprocess.check_call(['xorriso','-as','mkisofs','-quiet','-R','-hfsplus','-V','Master Bounce','-o',iso,root])
D=open(iso,'rb').read();S=512
if len(D)%S:D+=bytes(S-len(D)%S)
tot=len(D)//S
# particoes Apple gravadas pelo xorriso
bs=struct.unpack('>H',D[2:4])[0];pm=next(b for b in(512,1024,2048) if D[b:b+2]==b'PM');n=struct.unpack('>I',D[pm+4:pm+8])[0];P=[]
for i in range(n):
    e=D[pm*(i+1):pm*(i+1)+512];st,ln=struct.unpack('>II',e[8:16]);P.append((st*pm//S,ln*pm//S,e[16:48].split(b'\0')[0].decode(),e[48:80].split(b'\0')[0].decode()))
P.sort();print(bs,pm,P,tot)
parts=[(0,pm//S,'Driver Descriptor Map (DDM : 0)')];pos=pm//S
for i,(st,ln,nm,ty) in enumerate(P):
    if st>pos:parts.append((pos,st-pos,f' (Apple_Free : gap{i})'));pos=st
    ln=min(st+ln,tot)-pos
    if ln>0:parts.append((pos,ln,f'{nm} ({ty} : {i+1})'));pos+=ln
if pos<tot:parts.append((pos,tot-pos,' (Apple_Free : end)'))
assert sum(p[1] for p in parts)==tot
def ck(c):return struct.pack('>II',2,32)+struct.pack('>I',c)+bytes(124)
f=open(out,'wb');blk=[];mc=b'';dc=0;off=0;CH=512
for k,(st,ln,nm) in enumerate(parts):
    runs=b'';cnt=0;crc=zlib.crc32(D[st*S:(st+ln)*S])
    for s in range(0,ln,CH):
        c=min(CH,ln-s);b=D[(st+s)*S:(st+s+c)*S]
        if not b.strip(b'\0'):t,z=2,b''
        else:
            z=lzma.compress(b,format=lzma.FORMAT_XZ,check=lzma.CHECK_NONE,preset=9);t=0x80000008
            if len(z)>=len(b):t,z=1,b
        runs+=struct.pack('>IIQQQQ',t,0,s,c,off,len(z));cnt+=1;f.write(z);dc=zlib.crc32(z,dc);off+=len(z)
    runs+=struct.pack('>IIQQQQ',0xFFFFFFFF,0,ln,0,off,0);cnt+=1
    m=b'mish'+struct.pack('>IQQQII',1,st,ln,0,2056,k)+bytes(24)+ck(crc)+struct.pack('>I',cnt)+runs
    blk.append({'Attributes':'0x0050','CFName':nm,'Data':m,'ID':str(k-1),'Name':nm});mc+=struct.pack('>I',crc)
x=plistlib.dumps({'resource-fork':{'blkx':blk,'plst':[{'Attributes':'0x0050','Data':bytes(1032),'ID':'0','Name':''}]}},fmt=plistlib.FMT_XML)
f.write(x)
k=b'koly'+struct.pack('>IIIQQQQQII',4,512,1,0,0,off,0,0,1,1)+uuid.uuid4().bytes+ck(dc)+struct.pack('>QQ',off,len(x))+bytes(120)+ck(zlib.crc32(mc))+struct.pack('>IQ',1,tot)+bytes(12)
assert len(k)==512,len(k);f.write(k);f.close();print(os.path.getsize(out)/1e6,'MB')
