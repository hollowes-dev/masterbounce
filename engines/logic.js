// Logic: nao tem API. Abre o menu "All Tracks as Audio Files", aponta a pasta e acompanha os arquivos.
const fs=require('fs'),path=require('path'),os=require('os');
const {execFile}=require('child_process');
const {guess,sleep,UserError,Cancelled}=require('../util');
const run=(cmd,args,ms)=>new Promise((ok,no)=>execFile(cmd,args,{timeout:ms||0,maxBuffer:1<<24},(e,o,se)=>e?no(Object.assign(e,{se})):ok(o)));
const osa=()=>process.env.MB_OSASCRIPT||'/usr/bin/osascript';
const AUDIO=/\.(wav|aiff?|caf|m4a|mp3|flac)$/i;

const PROC=a=>path.join(a.path,'Contents/MacOS/');
async function running(a){if(process.env.MB_APPS)return false;try{return(await run('/usr/bin/pgrep',['-f',PROC(a)],5000)).trim()!==''}catch(e){return false}}
// So e chamado na fila, que exige o Logic fechado no inicio: nada do usuario esta aberto
async function quit(a){
  if(process.env.MB_APPS)return;
  run(osa(),['-l','JavaScript','-e','function run(a){Application(a[0]).quit()}',a.id],15000).catch(()=>{});
  for(let i=0;i<10;i++){await sleep(1000);if(!await running(a))return}
  try{await run('/usr/bin/pkill',['-TERM','-f',PROC(a)],5000)}catch(e){}
  for(let i=0;i<15&&await running(a);i++)await sleep(1000);
}
async function plist(f){const x=fs.readFileSync(f,'utf8');return x.startsWith('<?xml')?x:run('/usr/bin/plutil',['-convert','xml1','-o','-',f],10000)}
// Acha todos os Logic do Mac (Logic Pro X, Logic Pro e a edicao por assinatura) e le a identificacao de cada um
async function find(){
  const dirs=process.env.MB_APPS?[process.env.MB_APPS]:['/Applications',path.join(os.homedir(),'Applications')],hit=new Set(),out=[];
  for(const d of dirs)try{for(const f of fs.readdirSync(d))if(/^Logic Pro.*\.app$/i.test(f))hit.add(path.join(d,f))}catch(e){}
  if(!process.env.MB_APPS)try{for(const l of (await run('/usr/bin/mdfind',["kMDItemCFBundleIdentifier == 'com.apple.logic10'"],8000)).split('\n'))if(l&&!/\/(\.Trash|Volumes)\//.test(l))hit.add(l)}catch(e){}
  for(const p of hit)try{
    const x=await plist(path.join(p,'Contents/Info.plist')),g=k=>{const m=x.match(new RegExp(`<key>${k}</key>\\s*<string>([^<]*)<`));return m?m[1]:''};
    if(!/^com\.apple\./.test(g('CFBundleIdentifier')))continue;
    const v=g('CFBundleShortVersionString');if(parseInt(v,10)<10)continue;
    out.push({path:p,id:g('CFBundleIdentifier'),version:v,name:`${path.basename(p,'.app')} ${v}`.trim()});
  }catch(e){}
  return out.sort((a,b)=>b.version.localeCompare(a.version,'en',{numeric:true}));
}
async function meta(file){ // BPM, compasso e tom que o Logic grava no projeto
  const out={};
  try{
    const alt=path.join(file,'Alternatives'),d=fs.readdirSync(alt).filter(x=>/^\d+$/.test(x)).map(x=>path.join(alt,x,'MetaData.plist')).filter(p=>fs.existsSync(p)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)[0];
    const x=await plist(d);
    const g=k=>{const m=x.match(new RegExp(`<key>${k}</key>\\s*<(?:real|integer|string)>([^<]*)<`));return m&&m[1]};
    if(+g('BeatsPerMinute'))out.bpm=Math.round(+g('BeatsPerMinute')*1000)/1000;
    if(+g('SongSignatureNumerator')&&+g('SongSignatureDenominator'))out.sig=`${+g('SongSignatureNumerator')}/${+g('SongSignatureDenominator')}`;
    const k=g('SongKey');if(k)out.key=k.replace(/\s.*/,'')+(/minor/i.test(g('SongGenderKey')||'')?'m':'');
    if(+g('SampleRate'))out.rate=+g('SampleRate');
  }catch(e){}
  return out;
}
// tira o prefixo comum ("Musica - Bateria" -> "Bateria") quando ele termina num separador
function clean(names){
  let v=names.map(n=>n.replace(/\.[^.]+$/,''));
  if(v.length>2){let p=v[0];for(const n of v)while(!n.startsWith(p))p=p.slice(0,-1);const m=p.match(/^.*(?:[-_]| - )\s*/);if(m&&v.every(n=>n.length>m[0].length))v=v.map(n=>n.slice(m[0].length))}
  return v.map(n=>n.replace(/_bip(_\d+)?$/i,'').trim()||'Pista');
}
function list(dir){return fs.readdirSync(dir).filter(f=>AUDIO.test(f)&&!f.startsWith('.')).sort((a,b)=>a.localeCompare(b,'pt',{numeric:true}))}
function fromFolder(dir){
  const f=list(dir);if(!f.length)throw new UserError('Não há arquivos de áudio nesta pasta.');
  const n=clean(f);
  return{title:path.basename(dir),bpm:'',sig:'4/4',rate:0,dur:0,sel:null,markers:[],notes:[],tracks:f.map((x,i)=>({id:i,name:n[i],type:guess(n[i]),kind:'',depth:0,on:true,file:path.join(dir,x)}))};
}
const {js,TRACKS,WINS}=require('../detect');
async function openProject(project,logic){
  try{await run(process.env.MB_OPEN||'/usr/bin/open',['-a',logic.path,project],30000)}catch(e){throw new UserError('Não consegui abrir o projeto no '+logic.name+'. Abra o projeto nele uma vez e tente de novo.')}
}
// espera a janela do projeto aparecer e parar de mudar
async function waitOpen(logic,cb){
  let ok=0;for(let i=0;i<90;i++){if(cb.cancelled())throw new Cancelled();let w=[];try{w=await js(WINS,logic.id,8000)}catch(e){}ok=w.some(x=>/ - /.test(x.t)||x.d)?ok+1:0;if(ok>=3)return;await sleep(+process.env.MB_TICK||1000)}
}
// nomes das pistas lidos da tela; vazio quando o Logic nao os expoe
async function trackNames(logic){try{const n=await js(TRACKS,logic.id,30000);return Array.isArray(n)?n.map(x=>String(x).trim()).filter(Boolean):[]}catch(e){return[]}}
const UI=require('./logic-ui'),{jsx}=require('../detect');
const LOG=[];const log=(k,v)=>{LOG.push(`${new Date().toISOString().slice(11,19)} ${k}: ${typeof v==='string'?v:JSON.stringify(v)}`);if(LOG.length>60)LOG.shift()};
const WHY={nofront:'o Logic não veio para a frente',busy:'já havia uma janela aberta no Logic; feche-a e tente de novo',disabled:'o menu de exportar pistas está desativado; confira se a janela do projeto está aberta',semjanela:'a janela de exportação não abriu',nopanel:'a janela de exportação fechou antes da hora',preso:'a janela de exportação continuou aberta depois do Salvar',erro:'o macOS recusou o comando'};
// abre a janela de exportacao, escolhe a pasta e salva. Devolve '' ou o motivo da falha
async function drive(raw,logic,cb){
  const tick=+process.env.MB_TICK||700,step=async(n,scr,...a)=>{
    try{const r=await jsx(scr,[logic.id,...a],25000);log(n,r);return r}
    catch(e){const m=(e.se||e.message||'').trim();log(n,'ERRO '+m);
      if(/1002|-1719|-25211|assistive|assistiv/i.test(m))throw new UserError('O macOS bloqueou o controle do Logic. Em Acessibilidade, tire o Master Bounce da lista com o botão de menos e libere de novo.');
      if(/-1743|not authori[sz]ed|autorizad/i.test(m))throw new UserError('Falta permitir que o Master Bounce controle o Logic e o System Events: Preferências do Sistema, Segurança e Privacidade, Privacidade, Automação.');
      return{st:'erro'}}};
  LOG.length=0;
  // o clique no menu pode so voltar quando a janela fecha: nao espera por ele
  let first=null;const click=step('abrir menu',UI.OPEN).then(r=>first=r,e=>{first=e});
  let ok=false;
  for(let i=0;i<40;i++){
    await sleep(tick);if(cb.cancelled())throw new Cancelled();
    if(first instanceof Error)throw first;
    if(first&&['nologic','nofront','busy','disabled','erro'].includes(first.st)){if(first.st==='nologic')throw new UserError('O '+logic.name+' não está aberto. Abra o projeto nele e tente de novo.');return first.st}
    if(!first&&i<3)continue;
    const s=await step('janela',UI.STATE);if(s.panel){ok=true;break}
  }
  if(!ok)return'semjanela';
  let g=await step('pasta',UI.GOTO,raw);if(g.st!=='ok')return g.st;
  const v=await step('salvar',UI.SAVE);if(v.st!=='ok')return v.st;
  for(let i=0;i<8;i++){await sleep(tick);const s=await step('conferir',UI.STATE);if(!s.panel)return'';if(i===3)await step('salvar de novo',UI.SAVE)}
  return'preso';
}
async function exportAll(raw,clip,cb,logic){
  const old=clip.read();clip.write(raw);
  const why=await drive(raw,logic,cb);
  if(why)cb.manual(raw,WHY[why]||why);else setTimeout(()=>clip.write(old),3000);
  let last='',still=0;
  for(let i=0;;i++){ // acompanha a pasta ate os arquivos pararem de crescer
    if(cb.cancelled())throw new Cancelled();
    const f=list(raw),sig=f.map(x=>x+fs.statSync(path.join(raw,x)).size).join('|');
    cb.files(f.length);
    if(f.length&&sig===last)still++;else still=0;last=sig;
    if(f.length&&cb.finish())break;
    if(f.length&&still>=(+process.env.MB_STILL||15)){let busy=0;try{busy=(await jsx(UI.STATE,[logic.id],10000)).dialogs||0}catch(e){}if(!busy||still>=120)break}
    if(!f.length&&i===120&&!why)cb.manual(raw,'os arquivos não chegaram na pasta escolhida');
    if(!f.length&&i>900)throw new UserError('Nenhum arquivo chegou do Logic em 15 minutos.');
    await sleep(1000);
  }
}
const NOTE='O Logic não informa os markers: adicione as partes aqui, ou deixe em branco para o Master Live detectar.';
async function describe(project,title){const m=project?await meta(project):{};return{file:project||'',title:title||(project?path.basename(project).replace(/\.logicx?$/i,''):'Projeto do Logic'),bpm:'',sig:'4/4',rate:0,dur:0,sel:null,markers:[],...Object.fromEntries(Object.entries(m).filter(([,v])=>v)),notes:[m.bpm?NOTE:'Digite o BPM ao lado. '+NOTE]}}
// 1o caminho: le os nomes agora e exporta depois, no bounce
async function inspect(project,title,logic){
  const n=await trackNames(logic);if(!n.length)return null;
  return{...await describe(project,title),logic,later:true,tracks:n.map((x,i)=>({id:i,name:x,kind:'',depth:0,on:true}))};
}
// 2o caminho: exporta tudo primeiro e monta a lista pelos arquivos
async function grab(project,title,raw,clip,cb,logic){await exportAll(raw,clip,cb,logic);const f=fromFolder(raw);return{...await describe(project,title),logic,tracks:f.tracks}}
const key=n=>String(n).normalize('NFC').toLowerCase().replace(/[\/:_]+/g,' ').replace(/\s+/g,' ').trim();
function match(tracks,files,title){ // casa cada pista com o arquivo exportado; nomes repetidos seguem a ordem
  const names=clean(files),left=files.map((f,i)=>({f,k:key(names[i]),full:key(f.replace(/\.[^.]+$/,''))})),out=new Map();
  const take=(t,ok)=>{if(out.has(t.id))return;const i=left.findIndex(x=>ok(x,key(t.name)));if(i>=0)out.set(t.id,left.splice(i,1)[0].f)};
  for(const ok of [(x,n)=>x.k===n||x.full===n||x.full===key(title)+' - '+n||x.full===key(title)+' '+n,(x,n)=>x.full.endsWith(' '+n),(x,n)=>x.k.replace(/[ #.-]*\d+$/,'')===n])for(const t of tracks)take(t,ok);
  return{out,left:left.map(x=>x.f)};
}
async function bounce(ses,ids,o,cb){
  await exportAll(o.raw,cb.clip,cb,ses.logic);const files=list(o.raw),m=match(ses.tracks,files,ses.title);
  if(m.left.length)cb.note(`O Logic exportou arquivos que não casei com nenhuma pista: ${m.left.join(', ')}. Eles foram guardados na pasta "Sem grupo".`);
  if(!m.out.size)throw new UserError('Não consegui casar os arquivos do Logic com as pistas da lista. Clique no cartão do Logic segurando Option para exportar primeiro e agrupar depois.');
  return Object.assign(ids.map(id=>({id,file:m.out.has(id)?path.join(o.raw,m.out.get(id)):null})),{left:m.left.map(f=>path.join(o.raw,f))});
}
module.exports={inspect,bounce,match,openProject,waitOpen,trackNames,exportAll,LOG,running,quit,find,grab,fromFolder,clean,meta};
