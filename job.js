// Orquestra: sessao carregada -> pistas cruas -> WAV/MP3 -> pacote do Master Live.
const fs=require('fs'),path=require('path'),os=require('os');
const {Worker}=require('worker_threads');
const {safe,uniq,freeDir,UserError,Cancelled}=require('./util');
const E={reaper:require('./engines/reaper'),protools:require('./engines/protools'),logic:require('./engines/logic')};
const zip=require('./zip'),Cats=require('./ui/cats');
// nomes dos arquivos: {n} numero, {m} musica, {p} pista, {b} bpm
const NAMES={p:'{p}',np:'{n} {p}',mp:'{m} - {p}',mpb:'{m} - {p} - {b}'};
const label=(k,v)=>(NAMES[k]||'{p}').replace(/\{(\w)\}/g,(_,x)=>v[x]).replace(/ - $/,'');
class Pool{
  constructor(n){this.free=[];this.wait=[];this.all=[];this.jobs=new Map();this.k=0;
    for(let i=0;i<n;i++){const w=new Worker(path.join(__dirname,'audio.js'),{workerData:{mb:1,mods:process.env.NODE_PATH||''}});this.all.push(w);this.free.push(w);
      w.on('message',m=>{const j=this.jobs.get(m.id);if(!j)return;if('p' in m)return j.tick&&j.tick(m.p);this.done(w,m.id);m.err?j.no(new UserError(m.err)):j.ok(m.ok)});
      w.on('error',e=>{for(const [id,j] of this.jobs)if(j.w===w){this.jobs.delete(id);j.no(e)}})}}
  done(w,id){this.jobs.delete(id);this.free.push(w);this.next()}
  next(){while(this.free.length&&this.wait.length){const w=this.free.pop(),j=this.wait.shift();j.w=w;this.jobs.set(j.o.id,j);w.postMessage(j.o)}}
  run(o,tick){return new Promise((ok,no)=>{this.wait.push({o:{...o,id:++this.k},tick,ok,no});this.next()})}
  close(){this.all.forEach(w=>w.terminate())}
}
// o: {title,artist,key,bpm,sig,markers,tracks:[{id,name,type}],wav,mp3,kbps,pack,rate,dest,range,master,source,skipSilent}
async function run(ses,o,cb){
  if(!o.tracks.length)throw new UserError('Marque pelo menos uma pista.');
  const byGroup=o.by!=='track',{out:prints,empty}=Cats.resolve([...(o.full?[{name:'Música completa',not:[]}]:[]),...(o.prints||[])],o.tracks);
  if(empty.length)cb.note('Sem pistas para: '+empty.join(', ')+'.');
  if(!o.wav&&!o.mp3&&!o.pack&&!o.send)throw new UserError('Escolha pelo menos um formato de saída ou ligue o envio ao Master Live.');
  const live=o.pack||o.send;if(live&&!(+o.bpm>0))cb.note('Sem BPM: o Master Live vai detectar o andamento.');
  // o que sai como arquivo: um por grupo, ou um por pista
  const units=byGroup?Cats.groups(o.tracks,o.groups).map((g,i)=>({...g,key:'G'+i})):o.tracks.map(t=>({key:t.id,name:t.name,ids:[t.id],type:t.type,cat:t.cat}));
  prints.forEach((p,i)=>p.key='P'+i);
  const byKey=new Map(units.map(u=>[u.key,u])),tell=(k,st,x)=>{const u=byKey.get(k);if(u)cb.track(byGroup?null:k,st,{...x,cat:byGroup?u.cat:undefined})};
  fs.mkdirSync(o.dest,{recursive:true});
  const raw=fs.mkdtempSync(path.join(o.rawBase||os.tmpdir(),'Master Bounce ')),pool=new Pool(Math.max(1,Math.min(4,os.cpus().length-1)));
  let dir=null;
  try{
    const ids=o.tracks.map(t=>t.id),pt=ses.src==='protools',daw=pt||ses.src==='reaper'||(ses.src==='logic'&&ses.later);let files;
    cb.phase(daw?'daw':'conv');
    if(daw)files=await E[ses.src].bounce(ses,pt&&byGroup?[]:ids,{...o,raw,extras:[...(byGroup?units:[]),...prints]},{...cb,track:tell,progress:p=>cb.progress(p*.75)});
    else files=ids.map(id=>({id,file:ses.tracks.find(t=>t.id===id).file}));
    cb.phase('conv');
    // todas as saidas comecam e terminam juntas: a mais longa define o fim
    let at=new Map(),len=0;
    {const has=files.filter(f=>f.file),info=await Promise.all(has.map((f,i)=>pool.run({probe:1,src:f.file,out:path.join(raw,`mb-conv-${i}.wav`)})));
      has.forEach((f,i)=>f.file=info[i].file);
      const refs=info.map(x=>x.ref),lo=Math.min(...refs),stamp=(ses.src==='logic'||ses.src==='folder')&&refs.every(x=>x!==null)&&Math.max(...refs)-lo<1800; // marca de tempo gravada pela DAW
      info.forEach((x,i)=>{const t=stamp?x.ref-lo:0;at.set(has[i].file,t);len=Math.max(len,t+x.dur)})}
    const mixIn=src=>({srcs:src,at:src.map(f=>at.get(f)||0),len});
    const get=k=>(files.find(f=>f.id===k)||{}).file,srcOf=u=>pt?[get(u.key)].filter(Boolean):u.ids.map(get).filter(Boolean);
    const song=o.title||ses.title;dir=freeDir(o.dest,song);fs.mkdirSync(dir);
    const top=byGroup?'Grupos':'Pistas',wd=path.join(dir,top,'WAV'),md=path.join(dir,top,'MP3'),wantWav=o.wav||(live&&!o.mp3);
    if(wantWav)fs.mkdirSync(wd,{recursive:true});if(o.mp3)fs.mkdirSync(md,{recursive:true});
    const pad=Math.max(2,String(units.length).length),names=uniq(units.map((t,i)=>label(o.naming,{n:String(i+1).padStart(pad,'0'),m:song,p:t.name,b:o.bpm?o.bpm+' BPM':''}))),pr=[...units,...prints].map(()=>0),base=daw?.75:0,res=[],lost=[];
    const step=()=>cb.progress(base+(1-base)*.95*pr.reduce((a,b)=>a+b,0)/pr.length);
    await Promise.all(units.map(async(t,i)=>{
      const src=srcOf(t);if(!pt)for(const id of t.ids)if(!get(id))lost.push(o.tracks.find(x=>x.id===id).name);
      if(!src.length){tell(t.key,'missing');res[i]={t,missing:true};return}
      if(cb.cancelled())throw new Cancelled();
      const wav=wantWav?path.join(wd,names[i]+'.wav'):null,mp3=o.mp3?path.join(md,names[i]+'.mp3'):null;
      const r=await pool.run({...mixIn(src),wav,mp3,rate:o.rate||0,kbps:o.kbps,bits:o.bits,mono:o.mono},p=>{pr[i]=p;tell(t.key,'conv',{p});step()});
      pr[i]=1;const silent=r.peak<0.0001,skip=silent&&o.skipSilent;
      if(skip)for(const x of [wav,mp3])if(x)fs.unlinkSync(x);
      res[i]={t,name:names[i],wav,mp3,silent,skip,...r};
      tell(t.key,silent?'silent':'ok',{peaks:r.peaks,peak:r.peak,clip:r.clip});step();
    }));
    const mixes=[]; // no Pro Tools saem do motor dele; nas outras origens sao a soma das pistas
    if(prints.length){
      const xw=o.wav||!o.mp3?path.join(dir,'Mixes','WAV'):null,xm=o.mp3?path.join(dir,'Mixes','MP3'):null;for(const d of [xw,xm])if(d)fs.mkdirSync(d,{recursive:true});
      const pn=uniq(prints.map(p=>`${song} - ${p.name}`));
      await Promise.all(prints.map(async(p,i)=>{
        if(cb.cancelled())throw new Cancelled();
        const src=srcOf(p);if(!src.length){mixes[i]={name:p.name,missing:true};return}
        const r=await pool.run({...mixIn(src),wav:xw&&path.join(xw,pn[i]+'.wav'),mp3:xm&&path.join(xm,pn[i]+'.mp3'),rate:o.rate||0,kbps:o.kbps,bits:o.bits});
        pr[units.length+i]=1;step();mixes[i]={name:p.name,clip:r.clip,silent:r.peak<.0001,partial:!pt&&src.length<p.ids.length};
      }));
    }
    if(cb.cancelled())throw new Cancelled();
    if(files.left&&files.left.length){const d=path.join(dir,'Sem grupo');fs.mkdirSync(d);for(const f of files.left)fs.copyFileSync(f,path.join(d,path.basename(f)))}
    const good=res.filter(r=>!r.missing&&!r.skip);
    if(!good.length)throw new UserError('Tudo saiu mudo. No Pro Tools, deixe os aux de grupo em Solo Safe; no Reaper, confira se há áudio no trecho escolhido.');
    const out={dir,by:byGroup?'group':'track',tracks:good.length,silent:res.filter(r=>r.silent).map(r=>r.t.name),missing:[...new Set([...res.filter(r=>r.missing&&pt).map(r=>r.t.name),...lost])],clip:good.filter(r=>r.clip).map(r=>r.t.name),mixes:mixes.filter(m=>!m.missing).length,mixClip:mixes.filter(m=>m.clip).map(m=>m.name),mixBad:mixes.filter(m=>m.missing||m.partial||m.silent).map(m=>m.name),dur:len,full:!!o.full&&mixes.some(m=>m.name==='Música completa'&&!m.missing),rate:good[0].rate};
    if(live){
      const ext=wantWav?'wav':'mp3',off=o.range==='sel'&&ses.sel?ses.sel[0]:0;
      const man={format:'masterlive-song',version:1,title:song,artist:o.artist||'',key:o.key||'',bpm:+o.bpm||'',sig:o.sig||'4/4',offset:0,ref:/^(6|9|12)\/8$/.test(o.sig)?'quarter':'',dur:out.dur,source:ses.src+':'+(ses.file||ses.title),
        markers:(o.markers||[]).map(m=>({t:Math.round((m.t-off)*1000)/1000,name:m.name})).filter(m=>m.t>=-.02&&m.t<out.dur).map(m=>({...m,t:Math.max(0,m.t)})),
        tracks:good.map(r=>({file:`${r.name}.${ext}`,name:r.t.name,type:r.t.type}))};
      // recorte que nao comeca na cabeca do compasso: informa onde cai o primeiro tempo
      if(off&&man.bpm){const [n,d]=man.sig.split('/').map(Number),bar=n*(4/d)*60/man.bpm;man.offset=Math.round(((bar-off%bar)%bar)*1000)/1000}
      if(o.send)try{cb.deliver(man,good.map(r=>r[ext]));out.sent=true}catch(e){cb.note('Não consegui preparar o envio ao Master Live: '+e.message)}
      if(o.pack){const z=path.join(dir,safe(song)+'.zip');
        try{zip.write(z,[{name:'masterlive.json',data:Buffer.from(JSON.stringify(man,null,1))},...good.map(r=>({name:`${r.name}.${ext}`,file:r[ext]}))]);out.zip=z}
        catch(e){try{fs.unlinkSync(z)}catch(x){}cb.note('Não consegui montar o ZIP: '+e.message)}}
      if(!o.wav&&wantWav&&(out.sent||out.zip)){fs.rmSync(wd,{recursive:true});try{fs.rmdirSync(path.join(dir,top))}catch(e){}}
      if(!fs.readdirSync(dir).length){fs.rmdirSync(dir);out.dir=null}
    }
    cb.progress(1);return out;
  }catch(e){if(dir)fs.rmSync(dir,{recursive:true,force:true});throw e}
  finally{pool.close();fs.rmSync(raw,{recursive:true,force:true})}
}
module.exports={run,E,label};
