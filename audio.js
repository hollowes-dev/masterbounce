// Roda em worker: le WAV, grava WAV 24 bits e MP3, mede pico e forma de onda.
const fs=require('fs'),path=require('path'),os=require('os');
const {parentPort,workerData,isMainThread}=require('worker_threads');
const {execFileSync}=require('child_process');
// no conteudo atualizado, os modulos ficam no app instalado
const lib=n=>{const m=workerData&&workerData.mods;return m&&fs.existsSync(path.join(m,n))?require(path.join(m,n)):require(n)};
function header(fd){
  const b=Buffer.alloc(12);fs.readSync(fd,b,0,12,0);const id=b.toString('latin1',0,4);
  if(!['RIFF','RF64','BW64'].includes(id)||b.toString('latin1',8,12)!=='WAVE')return null;
  const size=fs.fstatSync(fd).size;let p=12,f=null,big=0,ref=null;
  while(p+8<=size){
    const h=Buffer.alloc(8);fs.readSync(fd,h,0,8,p);const k=h.toString('latin1',0,4);let n=h.readUInt32LE(4);
    if(k==='ds64'){const d=Buffer.alloc(16);fs.readSync(fd,d,0,16,p+8);big=Number(d.readBigUInt64LE(8))}
    if(k==='fmt '){const d=Buffer.alloc(Math.min(n,40));fs.readSync(fd,d,0,d.length,p+8);let t=d.readUInt16LE(0);if(t===0xFFFE&&d.length>=26)t=d.readUInt16LE(24);f={fmt:t,ch:d.readUInt16LE(2),rate:d.readUInt32LE(4),align:d.readUInt16LE(12),bits:d.readUInt16LE(14)}}
    if(k==='bext'&&n>=346){const d=Buffer.alloc(8);fs.readSync(fd,d,0,8,p+8+338);ref=Number(d.readBigUInt64LE(0))}
    if(k==='data'){if(n===0xFFFFFFFF)n=big||size-p-8;if(!f)return null;const len=Math.min(n,size-p-8);return{...f,ref,start:p+8,frames:Math.floor(len/f.align)}}
    p+=8+n+(n&1);
  }
  return null;
}
function reader(f){
  const w=f.align/f.ch;
  if(f.fmt===3&&w===4)return(b,o)=>b.readFloatLE(o);
  if(f.fmt===3&&w===8)return(b,o)=>b.readDoubleLE(o);
  if(f.fmt===1&&w===2)return(b,o)=>b.readInt16LE(o)/32768;
  if(f.fmt===1&&w===3)return(b,o)=>b.readIntLE(o,3)/8388608;
  if(f.fmt===1&&w===4)return(b,o)=>b.readInt32LE(o)/2147483648;
  throw new Error('Formato de áudio não suportado');
}
function wavHead(ch,rate,frames,bits=24){
  const w=bits/8,n=frames*ch*w,h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(Math.min(0xFFFFFFFF,36+n+(n&1)),4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(ch,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*ch*w,28);h.writeUInt16LE(ch*w,32);h.writeUInt16LE(bits,34);h.write('data',36);h.writeUInt32LE(n,40);return h;
}
// Soma varias pistas em um WAV 32 bits float temporario (mix)
// at: inicio de cada pista em segundos; len: duracao final em segundos (completa com silencio)
function sum(srcs,dest,at,len){
  const tmps=[],fs_=[];let out;
  try{
    let rate=0;
    for(const s of srcs){let p=s,fd=fs.openSync(p,'r'),f=header(fd);
      if(!f||(rate&&f.rate!==rate)){fs.closeSync(fd);p=`${dest}.${tmps.length}.wav`;tmps.push(p);execFileSync(process.env.MB_AFCONVERT||'/usr/bin/afconvert',['-f','WAVE','-d',`LEI24${rate?'@'+rate:''}`,'-r','127',s,p],{stdio:'pipe'});fd=fs.openSync(p,'r');f=header(fd)}
      rate=rate||f.rate;fs_.push({fd,f,rd:reader(f),w:f.align/f.ch,at:Math.round((at&&at[fs_.length]||0)*rate)})}
    const frames=Math.max(len?Math.round(len*rate):0,...fs_.map(x=>x.at+x.f.frames)),N=1<<15,mix=new Float32Array(N*2),h=wavHead(2,rate,frames,32);h.writeUInt16LE(3,20);
    out=fs.openSync(dest,'w');fs.writeSync(out,h);
    for(let i=0;i<frames;i+=N){const n=Math.min(N,frames-i);mix.fill(0);
      for(const x of fs_){const s0=Math.max(0,x.at-i),q=i+s0-x.at,m=Math.min(n-s0,x.f.frames-q);if(m<=0)continue;const b=Buffer.alloc(m*x.f.align);fs.readSync(x.fd,b,0,b.length,x.f.start+q*x.f.align);
        for(let k=0;k<m;k++){const o=k*x.f.align,l=x.rd(b,o),z=(s0+k)*2;mix[z]+=l;mix[z+1]+=x.f.ch>1?x.rd(b,o+x.w):l}}
      fs.writeSync(out,Buffer.from(mix.buffer,0,n*8))}
  }finally{for(const x of fs_)fs.closeSync(x.fd);if(out!==undefined)fs.closeSync(out);for(const t of tmps)try{fs.unlinkSync(t)}catch(e){}}
}
function isMono(fd,f){ // os dois lados iguais do comeco ao fim
  if(f.ch!==2)return false;const N=1<<16,b=Buffer.alloc(N*f.align),w=f.align/2;
  for(let i=0;i<f.frames;i+=N){const n=Math.min(N,f.frames-i);fs.readSync(fd,b,0,n*f.align,f.start+i*f.align);for(let k=0;k<n;k++){const o=k*f.align;if(b.compare(b,o,o+w,o+w,o+2*w))return false}}
  return true;
}
// duracao e marca de tempo da pista; o que nao for WAV vira WAV aqui
function probe(o){
  let src=o.src,fd=fs.openSync(src,'r'),f=header(fd);fs.closeSync(fd);
  if(!f){src=o.out;try{execFileSync(process.env.MB_AFCONVERT||'/usr/bin/afconvert',['-f','WAVE','-d','LEI24','-r','127',o.src,src],{stdio:'pipe'})}catch(e){throw new Error('Não consegui ler '+path.basename(o.src))}fd=fs.openSync(src,'r');f=header(fd);fs.closeSync(fd);if(!f)throw new Error('Não consegui ler '+path.basename(o.src))}
  return{file:src,rate:f.rate,ch:f.ch,dur:f.frames/f.rate,ref:f.ref===null?null:f.ref/f.rate};
}
async function convert(o,tick){ // o: {src|srcs,wav,mp3,rate,kbps,bits,mono}
  let sumd=null;
  if(o.srcs){sumd=path.join(os.tmpdir(),`mb-mix-${process.pid}-${Math.random().toString(36).slice(2)}.wav`);try{sum(o.srcs,sumd,o.at,o.len);return await convert({...o,srcs:null,src:sumd},tick)}finally{try{fs.unlinkSync(sumd)}catch(e){}}}
  let src=o.src,tmp=null,fd=fs.openSync(src,'r'),f=header(fd);
  const af=process.env.MB_AFCONVERT||'/usr/bin/afconvert';
  if(!f||(o.rate&&f.rate!==o.rate)){
    fs.closeSync(fd);tmp=path.join(os.tmpdir(),`mb-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
    try{execFileSync(af,['-f','WAVE','-d',`LEI24${o.rate?'@'+o.rate:''}`,'-r','127',src,tmp],{stdio:'pipe'})}catch(e){throw new Error('Não consegui converter '+path.basename(src))}
    src=tmp;fd=fs.openSync(src,'r');f=header(fd);if(!f)throw new Error('Não consegui ler '+path.basename(o.src));
  }
  let out=null,mfd=null,enc=null;
  try{
    const bits=o.bits===16?16:24,W=bits/8,ch=o.mono&&isMono(fd,f)?1:Math.min(2,f.ch),rd=reader(f),w=f.align/f.ch,N=1<<15,BINS=180,peaks=new Float32Array(BINS);let peak=0,clip=0;
    if(o.wav){out=fs.openSync(o.wav,'w');fs.writeSync(out,wavHead(ch,f.rate,f.frames,bits))}
    if(o.mp3){enc=await lib('wasm-media-encoders').createMp3Encoder();enc.configure({sampleRate:f.rate,channels:ch,bitrate:o.kbps||320});mfd=fs.openSync(o.mp3,'w')}
    const buf=Buffer.alloc(N*f.align),wb=Buffer.alloc(N*ch*W);
    for(let i=0;i<f.frames;i+=N){
      const n=Math.min(N,f.frames-i);fs.readSync(fd,buf,0,n*f.align,f.start+i*f.align);
      const pcm=[];for(let c=0;c<ch;c++)pcm.push(new Float32Array(n));
      for(let k=0;k<n;k++){const b=Math.min(BINS-1,Math.floor((i+k)/f.frames*BINS));
        for(let c=0;c<ch;c++){let x=rd(buf,k*f.align+c*w);const a=Math.abs(x);if(a>peak)peak=a;if(a>peaks[b])peaks[b]=a;if(a>1){clip++;x=x>0?1:-1}
          pcm[c][k]=x;if(W===3){let q=Math.round(x*8388608);if(q>8388607)q=8388607;wb.writeIntLE(q,(k*ch+c)*3,3)}else{let q=x?Math.round(x*32768+Math.random()-Math.random()):0;q=q>32767?32767:q<-32768?-32768:q;wb.writeInt16LE(q,(k*ch+c)*2)}}}
      if(out)fs.writeSync(out,wb,0,n*ch*W);
      if(enc){const d=enc.encode(pcm);if(d.length)fs.writeSync(mfd,Buffer.from(d))}
      if(tick&&(i/N)%16===0)tick(i/f.frames);
    }
    if(out&&(f.frames*ch*W)&1)fs.writeSync(out,Buffer.alloc(1));
    if(enc){const d=enc.finalize();if(d.length)fs.writeSync(mfd,Buffer.from(d))}
    return{peak,clip,rate:f.rate,ch,dur:f.frames/f.rate,peaks:Array.from(peaks,x=>Math.round(x*1000)/1000),srcBits:tmp?24:f.bits};
  }finally{fs.closeSync(fd);if(out!==null)fs.closeSync(out);if(mfd!==null)fs.closeSync(mfd);if(tmp)try{fs.unlinkSync(tmp)}catch(e){}}
}
if(!isMainThread&&workerData&&workerData.mb)parentPort.on('message',async j=>{try{parentPort.postMessage({id:j.id,ok:j.probe?probe(j):await convert(j,p=>parentPort.postMessage({id:j.id,p}))})}catch(e){parentPort.postMessage({id:j.id,err:e.message})}});
module.exports={probe,convert,header};
