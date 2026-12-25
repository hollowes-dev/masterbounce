// Pro Tools: fala com a sessao aberta pela API oficial (PTSL, porta 31416). Sola uma pista por vez e faz o bounce offline.
const path=require('path'),fs=require('fs');
const {guess,UserError,Cancelled}=require('../util');
const C={GetTrackList:3,OpenSession:1,CloseSession:17,GetTaskStatus:12,HostReadyCheck:13,ExportMix:28,GetSessionSampleRate:35,GetSessionName:42,GetSessionPath:43,GetPTSLVersion:55,GetMemoryLocations:69,RegisterConnection:70,SetTimelineSelection:81,GetTimelineSelection:82,SetTrackSoloState:86,GetTimeAsType:118,GetExportMixSourceList:128};
const TYPES=['?','midi','audio','aux','video','vca','tempo','markers','meter','key','chords','instrument','master','heat','folder','routing','lane'];
const kind=v=>{if(typeof v==='number')return TYPES[v]||'?';v=String(v).replace(/^TT(ype)?_/,'').toLowerCase();return{audiotrack:'audio',basicfolder:'folder',routingfolder:'routing',videotrack:'video'}[v]||v};
const LABEL={audio:'Áudio',aux:'Aux',instrument:'Instrumento',routing:'Pasta'};
let grpc,Svc;
function client(addr){
  if(!Svc){grpc=require('@grpc/grpc-js');const d=require('@grpc/proto-loader').loadSync(path.join(__dirname,'../ptsl.proto'),{keepCase:true,defaults:true});Svc=grpc.loadPackageDefinition(d).ptsl.PTSL}
  return new Svc(addr,grpc.credentials.createInsecure(),{'grpc.max_receive_message_length':64<<20});
}
class PT{
  constructor(addr){this.c=client(addr||process.env.MB_PTSL||'localhost:31416');this.sid='';this.ver=1}
  call(cmd,body,ms){
    return new Promise((ok,no)=>this.c.SendGrpcRequest({header:{command:C[cmd],version:this.ver,session_id:this.sid},request_body_json:body?JSON.stringify(body):''},ms?{deadline:Date.now()+ms}:{},(e,r)=>{
      if(e)return no(Object.assign(new Error(e.code===14||e.code===4?'offline':e.message),{offline:e.code===14||e.code===4}));
      const st=r.header&&r.header.status;
      if(st===3||st===6){try{return ok(r.response_body_json?JSON.parse(r.response_body_json):{})}catch(x){return ok({})}}
      let m='';try{m=JSON.parse(r.response_error_json).errors.map(x=>x.command_error_message||x.command_error_type).join('; ')}catch(x){m=r.response_error_json||`estado ${st}`}
      no(Object.assign(new Error(m),{pt:true}))}));
  }
  async open(){
    try{await this.call('HostReadyCheck',null,4000)}
    catch(e){throw new UserError(e.offline?'O Pro Tools não respondeu. Abra o Pro Tools (2023.12 ou mais novo) com a sessão e tente de novo.':'O Pro Tools ainda não está pronto. Feche janelas de aviso abertas nele e tente de novo.')}
    try{const v=await this.call('GetPTSLVersion',null,4000);this.ver=Math.min(5,Math.max(1,+v.version||1))}catch(e){this.ver=1}
    let r;try{r=await this.call('RegisterConnection',{company_name:'Master Live',application_name:'Master Bounce'},8000)}catch(e){throw new UserError('O Pro Tools recusou a conexão: '+e.message)}
    this.sid=r.session_id||'';return this;
  }
  close(){this.c.close()}
}
function secs(v,sr,bpm,sig){ // converte o texto do contador do Pro Tools em segundos
  v=String(v||'').trim();let m;
  if(/^\d+$/.test(v))return+v/sr;
  if(m=v.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/))return(+m[1]||0)*3600+ +m[2]*60+ +m[3];
  if(m=v.match(/^(\d+)\|\s*(\d+)(?:\|\s*(\d+))?$/)){const [n,d]=(sig||'4/4').split('/').map(Number);return((+m[1]-1)*n+(+m[2]-1))*(4/d)*60/(bpm||120)+(+(m[3]||0)/960)*60/(bpm||120)}
  return null;
}
async function toSec(pt,v,sr){
  if(/^\d+$/.test(String(v)))return+v/sr;
  for(const ty of ['TLType_MinSecs','TLType_BarsBeats','TLType_TimeCode']){
    const looks={TLType_MinSecs:/:\d+\.\d+$/,TLType_BarsBeats:/\|/,TLType_TimeCode:/:\d+[:;]\d+$/}[ty];
    if(looks.test(v))try{const r=await pt.call('GetTimeAsType',{location:{location:v,time_type:ty},time_type:'TLType_Samples'},8000),x=r.converted_location&&r.converted_location.location;if(/^\d+$/.test(x))return+x/sr}catch(e){}
  }
  return secs(v,sr);
}
async function status(){const pt=new PT();try{await pt.call('HostReadyCheck',null,1500);return true}catch(e){return!e.offline}finally{pt.close()}}
async function openSession(file){
  const pt=await new PT().open();
  try{let n;try{n=(await pt.call('GetSessionName',null,8000)).session_name}catch(e){}
    if(n)throw new UserError(`Feche a sessão "${n}" no Pro Tools antes de usar a fila.`);
    try{await pt.call('OpenSession',{session_path:file},180000)}catch(e){throw new UserError('O Pro Tools não conseguiu abrir '+path.basename(file)+': '+e.message)}
  }finally{pt.close()}
}
async function closeSession(){const pt=await new PT().open();try{await pt.call('CloseSession',{save_on_close:false},60000)}finally{pt.close()}}
async function inspect(){
  const pt=new PT();
  try{
    await pt.open();
    let name;try{name=(await pt.call('GetSessionName',null,8000)).session_name}catch(e){}
    if(!name)throw new UserError('Nenhuma sessão aberta no Pro Tools. Abra a sessão e tente de novo.');
    const sr=+String((await pt.call('GetSessionSampleRate',null,8000).catch(()=>({}))).sample_rate||48000).replace(/\D/g,'')||48000;
    const res=await pt.call('GetTrackList',{page_limit:0,track_filter_list:[{filter:'All',is_inverted:false}],is_filter_list_additive:true,pagination_request:{limit:1000,offset:0}},20000);
    const list=Array.isArray(res.track_list)?res.track_list:[],off=a=>a!==undefined&&!/None|Unknown/.test(String(a))&&a!==0&&a!==1&&a!==false;
    const use=list.filter(t=>LABEL[kind(t.type)]&&!off((t.track_attributes||{}).is_inactive));
    if(!use.length)throw new UserError('Esta sessão não tem pistas de áudio, instrumento ou aux ativas.');
    let sources=[];try{const r=await pt.call('GetExportMixSourceList',{type:'EMSType_PhysicalOut'},8000);sources=[].concat(r.source_list||[])}catch(e){}
    const notes=[],markers=[];
    try{const r=await pt.call('GetMemoryLocations',{pagination_request:{limit:1000,offset:0}},15000);let bad=0;
      for(const m of [].concat(r.memory_locations||[])){if(/None/.test(String(m.time_properties)))continue;const t=await toSec(pt,m.start_time,sr);if(t===null)bad++;else markers.push({t,name:m.name||`Parte ${markers.length+1}`})}
      markers.sort((a,b)=>a.t-b.t);if(bad)notes.push(`${bad} markers estão num formato de tempo que não consegui ler. Mude o contador do Pro Tools para Min:Secs e leia de novo.`)}catch(e){}
    let sel=null;try{const r=await pt.call('GetTimelineSelection',{location_type:'TLType_Samples'},8000);if(/^\d+$/.test(r.in_time)&&/^\d+$/.test(r.out_time)&&+r.out_time>+r.in_time)sel=[+r.in_time/sr,+r.out_time/sr]}catch(e){}
    notes.push('O Pro Tools não informa o BPM: digite o andamento ao lado.');
    return{title:name,bpm:'',sig:'4/4',rate:sr,dur:0,sel,markers,notes,sources,
      tracks:use.map((t,i)=>{const a=t.track_attributes||{},k=kind(t.type);return{id:i,name:t.name,type:guess(t.name),kind:LABEL[k],depth:0,on:(k==='audio'||k==='instrument')&&!a.is_muted,muted:!!a.is_muted,soloed:!!a.is_soloed}})};
  }finally{pt.close()}
}
function bodies(name,dir,rate,src){ // formatos aceitos por versoes diferentes da API
  const sr=[44100,48000,88200,96000,176400,192000].includes(rate)?'SR_'+rate:'SR_48000';
  const base=t=>({file_name:name,audio_info:{compression_type:'CT_PCM',export_format:'EF_Interleaved',bit_depth:'Bit24',sample_rate:sr,pad_to_frame_boundary:'TB_False',delivery_format:'EM_DF_SingleFile'},
    video_info:{include_video:'TB_False'},location_info:{import_after_bounce:'TB_False',file_destination:'EM_FD_Directory',directory:dir+'/'},dolby_atmos_info:{},offline_bounce:'TB_True',...t});
  return[base({file_type:'EMFType_WAV',mix_source_list:[{source_type:'EMSType_PhysicalOut',name:src}]}),base({file_type:'EM_WAV',mix_source_list:[{source_type:'PhysicalOut',name:src}]}),base({file_type:'EM_WAV',files_list:[{source_type:'PhysicalOut',name:src}]})];
}
async function bounce(ses,ids,o,cb){
  const pt=await new PT().open(),out=[],sel=[...ses.tracks.filter(t=>ids.includes(t.id)).map(t=>({id:t.id,name:t.name,solo:[t.name]})),...(o.extras||[]).map(p=>({id:p.key,name:p.name,solo:ses.tracks.filter(t=>p.ids.includes(t.id)).map(t=>t.name)}))],was=ses.tracks.filter(t=>t.soloed).map(t=>t.name);
  if(!o.source){pt.close();throw new UserError('Escolha a saída principal do Pro Tools (por exemplo, a saída 1-2 da sua interface).')}
  const dup=[...new Set(sel.flatMap(t=>t.solo))].length&&ses.tracks.filter(t=>sel.some(s=>s.solo.includes(t.name))).map(t=>t.name).find((n,i,v)=>v.indexOf(n)!==i);if(dup){pt.close();throw new UserError(`Há mais de uma pista chamada "${dup}" no Pro Tools. Renomeie uma delas.`)}
  const solo=(n,on)=>pt.call('SetTrackSoloState',{track_names:[].concat(n),enabled:on},15000);let cur=null,variant=-1;
  try{
    const now=(await pt.call('GetSessionName',null,8000)).session_name;if(now!==ses.title)throw new UserError(`A sessão aberta agora é "${now}". Leia as pistas de novo.`);
    if(o.range!=='sel')try{await pt.call('SetTimelineSelection',{play_start_marker_time:'0',in_time:'0',out_time:'0',location_type:'TLType_Samples'},8000)}catch(e){}
    if(was.length)await solo(was,false);
    for(let i=0;i<sel.length;i++){
      if(cb.cancelled())throw new Cancelled();
      const t=sel[i],base='MB'+String(t.id).padStart(4,'0');cb.track(t.id,'run');
      cur=t.solo;await solo(t.solo,true);
      const vs=bodies(base,o.raw,o.rate||ses.rate,o.source);let first=null,ok=false;
      for(let v=Math.max(0,variant);v<vs.length;v++){
        try{await pt.call('ExportMix',vs[v]);variant=v;ok=true;break}catch(e){first=first||e;if(e.offline||variant>=0)break}
      }
      if(!ok)throw new UserError(`O Pro Tools não conseguiu fazer o bounce de "${t.name}": ${first.message}`);
      await solo(t.solo,false);cur=null;
      const f=fs.readdirSync(o.raw).find(x=>x.startsWith(base)&&/\.wav$/i.test(x));out.push({id:t.id,file:f&&path.join(o.raw,f)});
      cb.track(t.id,'raw');cb.progress((i+1)/sel.length);
    }
    if(out.every(x=>!x.file))throw new UserError('O Pro Tools terminou, mas os arquivos não apareceram na pasta temporária.');
    return out;
  }catch(e){if(e.offline)throw new UserError('A conexão com o Pro Tools caiu no meio do bounce. Confira o solo das pistas e tente de novo.');throw e}
  finally{try{if(cur)await solo(cur,false)}catch(e){}try{if(was.length)await solo(was,true)}catch(e){}pt.close()}
}
let keep=null; // uma conexao so para o reconhecimento automatico
async function session(){
  try{if(!keep){const p=new PT();try{await p.call('HostReadyCheck',null,1500);await p.open()}catch(e){p.close();throw e}keep=p}
    return(await keep.call('GetSessionName',null,3000)).session_name||null}
  catch(e){if(e.pt&&keep)return null;if(keep){keep.close();keep=null}return null}
}
async function find(){
  const os=require('os'),{execFile}=require('child_process'),dirs=process.env.MB_APPS?[process.env.MB_APPS]:['/Applications',path.join(os.homedir(),'Applications')];
  for(const d of dirs)try{const f=fs.readdirSync(d).find(x=>/^Pro Tools( (Intro|Artist|Studio|Ultimate|Developer).*)?\.app$/i.test(x));if(f)return path.join(d,f)}catch(e){}
  if(process.env.MB_APPS)return'';return new Promise(r=>execFile('/usr/bin/mdfind',["kMDItemCFBundleIdentifier == 'com.avid.ProTools'"],{timeout:8000},(e,o)=>r(e?'':o.trim().split('\n')[0])));
}
module.exports={find,session,openSession,closeSession,inspect,bounce,status,secs,kind,C};
