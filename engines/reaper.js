// Reaper: le o .rpp, monta uma copia temporaria com o render configurado e chama REAPER -renderproject.
const fs=require('fs'),path=require('path'),os=require('os');
const {spawn,execFile}=require('child_process');
const {guess,sleep,UserError,Cancelled}=require('../util');

function tokens(line){ // nomes no RPP vem com aspas duplas, simples ou crase
  const out=[];let i=0;
  while(i<line.length){
    if(/\s/.test(line[i])){i++;continue}
    const q=line[i];
    if(q==='"'||q==="'"||q==='`'){let j=line.indexOf(q,i+1);if(j<0)j=line.length;out.push(line.slice(i+1,j));i=j+1}
    else{let j=i;while(j<line.length&&!/\s/.test(line[j]))j++;out.push(line.slice(i,j));i=j}
  }
  return out;
}
function parse(text){
  if(!/^\s*<REAPER_PROJECT/.test(text))throw new UserError('Este arquivo não é um projeto do Reaper (.rpp).');
  const st=[],s={bpm:120,sig:'4/4',rate:0,dur:0,sel:null,tracks:[],marks:[],tempos:new Set()};
  let t=null,it=null,fold=0;const open={};
  for(const raw of text.split(/\r?\n/)){
    const l=raw.trim();if(!l)continue;
    if(l[0]==='<'){
      const k=l.slice(1).split(/\s/)[0];
      if(k==='TRACK'&&st.length===1){t={id:s.tracks.length,name:'',mute:false,depth:fold,folder:false,items:0};s.tracks.push(t)}
      if(k==='ITEM'&&t){it={p:0,l:0};t.items++}
      st.push(k);continue}
    if(l==='>'){const k=st.pop();if(k==='ITEM'&&it){s.dur=Math.max(s.dur,it.p+it.l);it=null}if(k==='TRACK'&&st.length===1)t=null;continue}
    const top=st[st.length-1],a=tokens(l);
    if(st.length===1){
      if(a[0]==='TEMPO'){s.bpm=+a[1]||120;s.sig=`${a[2]||4}/${a[3]||4}`}
      else if(a[0]==='SAMPLERATE'){s.rate=+a[2]?+a[1]:0}
      else if(a[0]==='SELECTION'&&+a[2]>+a[1])s.sel=[+a[1],+a[2]];
      else if(a[0]==='MARKER'){const [,id,pos,name,rg]=a;
        if(+rg&1){if(open[id]){delete open[id];continue}open[id]=1}
        s.marks.push({t:+pos,name:name||`Parte ${s.marks.length+1}`})}
    }else if(top==='TRACK'&&t){
      if(a[0]==='NAME')t.name=a[1]||'';
      else if(a[0]==='MUTESOLO')t.mute=a[1]==='1';
      else if(a[0]==='ISBUS'){if(a[1]==='1')t.folder=true;fold=Math.max(0,fold+(+a[2]||0))}
    }else if(top==='ITEM'&&it){if(a[0]==='POSITION')it.p=+a[1];if(a[0]==='LENGTH')it.l=+a[1]}
    else if(top==='TEMPOENVEX'&&a[0]==='PT')s.tempos.add((+a[2]).toFixed(2));
  }
  s.marks.sort((x,y)=>x.t-y.t);s.marks=s.marks.filter((m,i,v)=>!i||m.t-v[i-1].t>.05);
  s.tracks.forEach((x,i)=>x.name=x.name||`Pista ${i+1}`);
  return s;
}
const tag=id=>'MB'+String(id).padStart(4,'0');
function rewrite(text,o){ // o: {ids:Set, dir, rate, range:'all'|'sel', master}
  const nl=text.includes('\r\n')?'\r\n':'\n',out=[],st=[];let n=-1,skip=0,done=false,seen=null;
  const cfg=[`RENDER_FILE "${o.dir}"`,'RENDER_PATTERN $track',`RENDER_FMT 0 2 ${o.rate||0}`,'RENDER_1X 0',`RENDER_RANGE ${o.range==='sel'?2:1} 0 0 ${o.range==='sel'?0:2} 2000`,'RENDER_RESAMPLE 3 0 1','RENDER_ADDTOPROJ 0',`RENDER_STEMS ${o.master?128:2}`,'RENDER_DITHER 0','<RENDER_CFG','  ZXZhdxgAAA==','>'].map(x=>'  '+x);
  for(const raw of text.split(/\r?\n/)){
    const l=raw.trim();
    if(skip){if(l[0]==='<')skip++;else if(l==='>')skip--;continue}
    if(l[0]==='<'){
      const k=l.slice(1).split(/\s/)[0];
      if(st.length===1&&/^RENDER_CFG/.test(k)){skip=1;continue}
      if(st.length===1&&k==='TRACK'){n++;seen={}}
      st.push(k);out.push(raw);
      if(st.length===1&&!done){out.push(...cfg);done=true}
      continue}
    if(l==='>'){if(st.length===2&&st[1]==='TRACK'&&!seen.SEL)out.push(`    SEL ${o.ids.has(n)?1:0}`);st.pop();out.push(raw);continue}
    if(st.length===1&&/^RENDER_/.test(l))continue;
    if(st.length===2&&st[1]==='TRACK'){
      const k=l.split(/\s/)[0],on=o.ids.has(n);
      if(k==='NAME'){out.push(`    NAME ${tag(n)}`);continue}
      if(k==='SEL'){seen.SEL=1;out.push(`    SEL ${on?1:0}`);continue}
      if(k==='MUTESOLO'){const a=l.split(/\s+/);out.push(`    MUTESOLO ${on?0:a[1]} 0 ${a[3]||0}`);continue}
    }
    out.push(raw);
  }
  return out.join(nl);
}
async function find(){
  if(process.env.MB_REAPER)return process.env.MB_REAPER;
  const c=[];for(const b of ['/Applications',path.join(os.homedir(),'Applications')])for(const n of ['REAPER','REAPER64','REAPER-ARM'])c.push(path.join(b,n+'.app'));
  const hit=await new Promise(r=>execFile('/usr/bin/mdfind',["kMDItemCFBundleIdentifier == 'com.cockos.reaper'"],(e,o)=>r(e?'':o.trim().split('\n')[0])));
  if(hit)c.push(hit);
  for(const a of c){const p=path.join(a,'Contents/MacOS/REAPER');if(fs.existsSync(p))return p}
  return null;
}
async function inspect(file){
  const s=parse(fs.readFileSync(file,'utf8')),notes=[];
  if(!s.tracks.length)throw new UserError('Este projeto não tem pistas.');
  if(s.tempos.size>1)notes.push('Este projeto muda de andamento no meio. O pacote leva só o BPM inicial.');
  return{file,title:path.basename(file).replace(/\.rpp$/i,''),bpm:Math.round(s.bpm*1000)/1000,sig:s.sig,rate:s.rate,dur:s.dur,sel:s.sel,markers:s.marks,notes,
    tracks:s.tracks.map(t=>({id:t.id,name:t.name,type:guess(t.name),kind:t.folder?'Pasta':'',depth:t.depth,on:!t.mute&&t.depth===0&&(t.folder||t.items>0),muted:t.mute}))};
}
async function bounce(ses,ids,o,cb){
  const exe=await find();if(!exe)throw new UserError('Não encontrei o Reaper. Instale-o na pasta Aplicativos e tente de novo.');
  const text=fs.readFileSync(ses.file,'utf8'),now=parse(text);
  if(now.tracks.length!==ses.tracks.length)throw new UserError('O projeto mudou desde que foi aberto aqui. Abra o arquivo .rpp de novo.');
  // a copia fica ao lado do original para que os audios com caminho relativo sejam encontrados
  const tmp=path.join(path.dirname(ses.file),`.masterbounce-${Date.now()}.rpp`);
  try{fs.writeFileSync(tmp,rewrite(text,{ids:new Set(ids),dir:o.raw,rate:o.rate,range:o.range,master:o.master}))}
  catch(e){throw new UserError('Não consegui gravar na pasta do projeto do Reaper. Verifique a permissão da pasta.')}
  const span=o.range==='sel'&&ses.sel?ses.sel[1]-ses.sel[0]:ses.dur,want=Math.max(1,span*(o.rate||ses.rate||44100)*6*ids.length);
  let child,err='',dead=false,code=null;
  try{
    child=spawn(exe,['-newinst','-nosplash','-renderproject',tmp],{stdio:['ignore','ignore','pipe']});
    child.stderr.on('data',d=>err=(err+d).slice(-2000));
    child.on('error',e=>{err=e.message;dead=true});child.on('close',c=>{code=c;dead=true});
    while(!dead){
      if(cb.cancelled()){child.kill();throw new Cancelled()}
      let sz=0;for(const f of fs.readdirSync(o.raw))try{sz+=fs.statSync(path.join(o.raw,f)).size}catch(e){}
      cb.progress(Math.min(.98,sz/want));await sleep(300);
    }
  }finally{for(const f of [tmp,tmp+'-bak',tmp.replace(/rpp$/,'rpp-bak')])try{fs.unlinkSync(f)}catch(e){}}
  const files=fs.readdirSync(o.raw),got=ids.map(id=>({id,file:files.find(f=>f.toUpperCase().startsWith(tag(id))&&/\.wav$/i.test(f))}));
  if(got.every(g=>!g.file))throw new UserError(`O Reaper terminou sem gerar as pistas${code?` (código ${code})`:''}. Abra o projeto no Reaper, confira se nenhum aviso de plugin ou áudio ausente aparece, e tente de novo.`);
  return got.map(g=>({id:g.id,file:g.file&&path.join(o.raw,g.file)}));
}
module.exports={parse,rewrite,inspect,bounce,find,tag};
