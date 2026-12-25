// Descobre qual DAW esta aberta e qual projeto. Nao mexe em nada: so le processos, janelas e o reaper.ini.
const fs=require('fs'),path=require('path'),os=require('os'),{execFile}=require('child_process');
const run=(c,a,ms)=>new Promise((ok,no)=>execFile(c,a,{timeout:ms||8000,maxBuffer:1<<24},(e,o,se)=>e?no(Object.assign(e,{se})):ok(o)));
const osa=()=>process.env.MB_OSASCRIPT||'/usr/bin/osascript';
const WINS=`function run(a){const ps=Application('System Events').processes.whose({bundleIdentifier:a[0]})();if(!ps.length)return '[]';const out=[];for(const w of ps[0].windows()){let t='',d='';try{t=w.name()||''}catch(e){}try{d=w.attributes.byName('AXDocument').value()||''}catch(e){}out.push({t:String(t),d:String(d)})}return JSON.stringify(out)}`;
// Procura a lista de cabecalhos. 1) irmaos com descricao do tipo: Track 1 "Bateria"  2) irmaos que tem botoes Mute/Solo dentro
const TRACKS=`function run(a){
  const ps=Application('System Events').processes.whose({bundleIdentifier:a[0]})();if(!ps.length)return '[]';
  const RX=/^\\s*\\S{1,12}\\s+(\\d+)\\s*[:,]?\\s*["\\u201c\\u201d\\u201e\\u00ab'\\u2018](.+)["\\u201d\\u201c\\u00bb'\\u2019]/,t0=Date.now(),q=[],late=()=>Date.now()-t0>22000;let best=[],alt=[],seen=0;
  const str=x=>x===null||x===undefined?'':String(x),bulk=(el,k)=>{try{return el.uiElements[k]().map(str)}catch(e){return[]}};
  const nameOf=el=>{let r=bulk(el,'role'),v=[],d=bulk(el,'description');try{v=el.uiElements.value().map(str)}catch(e){}
    for(let i=0;i<r.length;i++)if(/TextField|StaticText/.test(r[i])){const n=(v[i]||d[i]||'').trim();if(n&&!/^[-+\\d.,: ]+$/.test(n)&&!/^(text|texto|edit|field)/i.test(n))return n}return''};
  for(const w of ps[0].windows())q.push(w);
  while(q.length&&seen<700&&!late()){const el=q.shift();seen++;const d=bulk(el,'description'),r=bulk(el,'role');if(!r.length)continue;
    const m=d.map(x=>RX.exec(x)).filter(Boolean);
    if(m.length>best.length)best=m.map(x=>[+x[1],x[2]]);
    if(best.length>1)break;
    let k=[];try{k=el.uiElements()}catch(e){continue}
    if(m.length)continue;
    const box=k.filter((x,i)=>/Layout|Group|Row|Cell/.test(r[i]));
    if(!alt.length&&box.length>1){const has=x=>{const z=bulk(x,'description').concat(bulk(x,'title'),bulk(x,'help')).join('|');return/\\bmute|\\bsolo/i.test(z)};
      if(has(box[0])&&has(box[1])){const n=[];for(const x of box){if(late())break;if(!has(x))continue;const y=nameOf(x)||str(d[k.indexOf(x)]).trim();if(y)n.push(y)}if(n.length>1&&new Set(n).size>1)alt=n}}
    k.forEach((x,i)=>{if(/Group|Split|Scroll|List|Layout|Outline|Table|Row|Unknown|Tab/.test(r[i]))q.push(x)})}
  if(!best.length)return JSON.stringify(alt);
  const u=new Map();best.forEach(x=>{if(!u.has(x[0]))u.set(x[0],x[1])});return JSON.stringify([...u].sort((x,y)=>x[0]-y[0]).map(x=>x[1]))}`;
// Retrato da tela do Logic para o diagnostico
const TREE=`function run(a){const ps=Application('System Events').processes.whose({bundleIdentifier:a[0]})();if(!ps.length)return 'processo nao encontrado';
  const out=[],t0=Date.now(),str=x=>x===null||x===undefined?'':String(x).slice(0,90);let n=0;
  const go=(el,dep)=>{if(dep>11||n>1800||Date.now()-t0>45000)return;let r=[],d=[],t=[],k=[];try{r=el.uiElements.role()}catch(e){out.push(' '.repeat(dep)+'! '+e.message);return}try{d=el.uiElements.description()}catch(e){}try{t=el.uiElements.title()}catch(e){}
    r.forEach((x,i)=>{n++;out.push(' '.repeat(dep)+str(x)+' | '+str(d[i])+' | '+str(t[i]))});
    try{k=el.uiElements()}catch(e){return}k.forEach((x,i)=>{if(!/Button|CheckBox|Static|Image|Slider|Menu|Indicator|TextField/.test(str(r[i]))){out.push(' '.repeat(dep)+'> '+i+' '+str(r[i])+' '+str(d[i]));go(x,dep+1)}})};
  for(const w of ps[0].windows()){let t='';try{t=w.name()}catch(e){}out.push('JANELA '+t);go(w,1)}return out.join('\\n')}`;
const jsx=(s,a,ms)=>run(osa(),['-l','JavaScript','-e',s,...a],ms).then(o=>JSON.parse(o.trim()));
const js=(s,id,ms)=>run(osa(),['-l','JavaScript','-e',s,id],ms).then(o=>JSON.parse(o.trim()||'[]'));
async function procs(){
  let o='';try{o=process.env.MB_PS!==undefined?process.env.MB_PS:await run('/bin/ps',['-axo','comm='],5000)}catch(e){}
  const l=o.split('\n'),hit=r=>l.map(x=>x.trim()).find(x=>r.test(x));
  const lg=hit(/\/Logic Pro[^/]*\.app\/Contents\/MacOS\/Logic Pro[^/]*$/);
  return{reaper:!!hit(/\/REAPER[^/]*\.app\/Contents\/MacOS\/REAPER$/),protools:!!hit(/\/Pro Tools[^/]*\.app\/Contents\/MacOS\/Pro Tools[^/]*$/),logic:lg?lg.replace(/\/Contents\/MacOS\/.*$/,''):null};
}
const uri=d=>{if(!d)return'';try{return d.startsWith('file:')?decodeURIComponent(new URL(d).pathname).replace(/\/$/,''):d.startsWith('/')?d:''}catch(e){return''}};
function reaperFrom(wins,ini){ // titulo "Musica.rpp [modified] - REAPER v7..." + projetos recentes do reaper.ini
  const w=wins.map(x=>x.t).find(t=>/ - REAPER\b/.test(t));if(!w)return null;
  const dirty=/\[modified\]/i.test(w),name=w.replace(/ - REAPER\b.*$/,'').replace(/\s*\[modified\]\s*/i,'').trim();if(!name||/^\[?unsaved/i.test(name))return{title:'',file:'',dirty};
  const files=[...String(ini).matchAll(/^(?:lastproject|projecttab\d+|recent\d+)=(.+)$/gmi)].map(m=>m[1].trim()),b=s=>path.basename(s).replace(/\.rpp$/i,'').normalize('NFC').toLowerCase();
  const f=files.filter(x=>b(x)===b(name)&&fs.existsSync(x)).sort((x,y)=>fs.statSync(y).mtimeMs-fs.statSync(x).mtimeMs)[0]||'';
  return{title:name.replace(/\.rpp$/i,''),file:f,dirty};
}
function logicFrom(wins){
  const w=wins.find(x=>uri(x.d))||wins.find(x=>/ - /.test(x.t));if(!w)return null;const f=uri(w.d);
  return{file:f,title:f?path.basename(f).replace(/\.logicx?$/i,''):w.t.replace(/ - [^-]*$/,'')};
}
// o reaper.ini pode demorar a listar o projeto: procura pelo nome no Spotlight
const spots=new Map();
async function spot(name){
  if(spots.has(name)&&Date.now()-spots.get(name)[1]<30000)return spots.get(name)[0];let f='';
  try{f=(await run(process.env.MB_MDFIND||'/usr/bin/mdfind',['-name',name+'.rpp'],8000)).split('\n').filter(x=>path.basename(x).normalize('NFC').toLowerCase()===(name+'.rpp').normalize('NFC').toLowerCase()&&fs.existsSync(x)&&!/\/\.Trash\//.test(x)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0]||''}catch(e){}
  spots.set(name,[f,Date.now()]);return f;
}
async function detect(pt){ // pt: funcao que devolve o nome da sessao do Pro Tools ou null
  const p=await procs(),out={running:p,denied:''};
  if(p.protools||process.env.MB_PTSL){const t=await pt().catch(()=>null);if(t)out.protools={title:t}}
  const wins=async id=>{try{return await js(WINS,id,8000)}catch(e){const m=e.se||'';out.denied=/-1743|not authori[sz]ed|autorizad/i.test(m)?'auto':/-1719|-25211|1002|not allowed|assist/i.test(m)?'ax':out.denied||'erro';out.error=(m||e.message).trim().slice(0,300);return[]}};
  if(p.logic){const l=logicFrom(await wins('com.apple.logic10'));if(l)out.logic={...l,app:p.logic}}
  if(p.reaper){let ini='';try{ini=fs.readFileSync(process.env.MB_REAPER_INI||path.join(os.homedir(),'Library/Application Support/REAPER/reaper.ini'),'utf8')}catch(e){}
    const r=reaperFrom(await wins('com.cockos.reaper'),ini);if(r&&r.title&&!r.file)r.file=await spot(r.title);if(r)out.reaper=r}
  return out;
}
async function report(info){ // texto para o usuario enviar quando algo nao for reconhecido
  const L=[...Object.entries(info).map(([k,v])=>`${k}: ${v}`)],add=(t,x)=>L.push('','== '+t,typeof x==='string'?x:JSON.stringify(x,null,1));
  const step=async(t,f)=>{try{add(t,await f())}catch(e){add(t,'ERRO '+(e.se||e.message))}};
  const p=await procs();add('Abertos',p);
  add('Ultima exportacao do Logic',require('./engines/logic').LOG.join('\n')||'nenhuma nesta sessao');
  if(p.logic){await step('Logic: janelas',()=>js(WINS,'com.apple.logic10',10000));await step('Logic: pistas lidas',()=>js(TRACKS,'com.apple.logic10',40000));await step('Logic: tela',()=>run(osa(),['-l','JavaScript','-e',TREE,'com.apple.logic10'],70000))}
  if(p.reaper){await step('Reaper: janelas',()=>js(WINS,'com.cockos.reaper',10000));await step('Reaper: projetos recentes',()=>fs.readFileSync(process.env.MB_REAPER_INI||path.join(os.homedir(),'Library/Application Support/REAPER/reaper.ini'),'utf8').split('\n').filter(x=>/^(lastproject|projecttab|recent\d)/i.test(x)).join('\n'))}
  return L.join('\n')+'\n';
}
// Icone do proprio programa instalado, lido do .app do usuario
async function icon(appPath){
  const tmp=path.join(os.tmpdir(),`mb-icon-${process.pid}-${Math.random().toString(36).slice(2)}.png`);
  try{
    const res=path.join(appPath,'Contents/Resources');let x=fs.readFileSync(path.join(appPath,'Contents/Info.plist'),'utf8');
    if(!x.startsWith('<?xml'))x=await run('/usr/bin/plutil',['-convert','xml1','-o','-',path.join(appPath,'Contents/Info.plist')],8000);
    const n=(x.match(/<key>CFBundleIconFile<\/key>\s*<string>([^<]+)</)||[])[1],all=fs.readdirSync(res).filter(f=>/\.icns$/i.test(f));
    const f=all.find(f=>n&&f.toLowerCase()===(n.replace(/\.icns$/i,'')+'.icns').toLowerCase())||all.find(f=>/^app/i.test(f));if(!f)return'';
    await run(process.env.MB_SIPS||'/usr/bin/sips',['-s','format','png','-Z','256',path.join(res,f),'--out',tmp],10000);
    return'data:image/png;base64,'+fs.readFileSync(tmp).toString('base64');
  }catch(e){return''}finally{try{fs.unlinkSync(tmp)}catch(e){}}
}
module.exports={icon,jsx,report,detect,procs,js,WINS,TRACKS,reaperFrom,logicFrom,run};
