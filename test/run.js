const assert=require('assert'),fs=require('fs'),path=require('path'),{execFileSync,execSync}=require('child_process');
const {run,E}=require('../job'),{wav}=require('./fake'),pts=require('./ptserver');
process.env.MB_REAPER=path.join(__dirname,'REAPER');process.env.MB_AFCONVERT=path.join(__dirname,'afconvert');process.env.MB_OSASCRIPT=path.join(__dirname,'osascript');process.env.MB_OPEN='/bin/true';process.env.MB_STILL='2';process.env.MB_PS='';
fs.writeFileSync(process.env.MB_AFCONVERT,'#!/bin/sh\n# simula -f WAVE -d LEI24@rate -r 127 in out\nr=${4#LEI24}; r=${r#@}\nexec ffmpeg -v error -y -i "$7" ${r:+-ar $r} -c:a pcm_s24le "$8"\n',{mode:0o755});
const Cats=require('../ui/cats'),withCat=ts=>ts.map(t=>({...t,cat:Cats.cat(t.name)}));
const D='/tmp/fx/out';fs.rmSync(D,{recursive:true,force:true});
const cb=(x={})=>{const l=[],n=[];return{l,n,cancelled:()=>false,progress:p=>{assert(p>=0&&p<=1.0001,p)},phase(){},track:(id,st,v)=>l.push([id,st,v]),note:t=>n.push(t),manual(){},files(){},finish:()=>false,...x}};
const probe=f=>JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',f])).streams[0];
const base={by:'track',wav:true,mp3:true,pack:true,kbps:320,rate:0,dest:D,skipSilent:true,artist:'Eu',key:'G'};
const T=[];const test=(n,f)=>T.push([n,f]);
test('reaper: leitura do projeto',async()=>{
  const s=await E.reaper.inspect('/tmp/fx/Canção de Teste.rpp');
  assert.equal(s.bpm,92);assert.equal(s.dur,32);assert.deepEqual(s.sel.map(Math.round),[10,21]);
  assert.deepEqual(s.tracks.map(t=>[t.name,t.type,t.on,t.depth]),[['Click','click',true,0],['Guia voz','cues',true,0],['Bateria "seca"','mt',true,0],['Bumbo/Caixa','mt',false,1],['Overs','mt',false,1],['Teclado','mt',true,0],['Baixo','mt',false,0]]);
  assert.deepEqual(s.markers.map(m=>m.name),['Intro','Verso 1','Refrão']);
});
test('reaper: bounce completo',async()=>{
  const s={...await E.reaper.inspect('/tmp/fx/Canção de Teste.rpp'),src:'reaper'},c=cb(),orig=fs.readFileSync(s.file);
  const r=await run(s,{...base,title:s.title,bpm:92,sig:'4/4',markers:s.markers,range:'all',tracks:s.tracks.filter(t=>t.on||t.name==='Baixo')},c);
  assert.deepEqual(r.silent,['Teclado']);assert.equal(r.tracks,4);
  const w=probe(path.join(r.dir,'Pistas','WAV','Bateria seca.wav'));assert.equal(w.codec_name,'pcm_s24le');assert.equal(w.sample_rate,'48000');assert.equal(+w.duration,8);
  const m=probe(path.join(r.dir,'Pistas','MP3','Baixo.mp3'));assert.equal(m.codec_name,'mp3');assert(Math.abs(m.bit_rate-320000)<9000,m.bit_rate);
  const last=fs.readFileSync('/tmp/last.rpp','utf8');assert.equal((last.match(/RENDER_CFG/g)||[]).length,1);assert(!last.includes('antigo')&&last.includes('RENDER_STEMS 2')&&/NAME MB0006\r?\n\s+MUTESOLO 0 0 0/.test(last)&&!/MUTESOLO \d 1/.test(last));
  assert(orig.equals(fs.readFileSync(s.file)),'original intacto');assert.deepEqual(fs.readdirSync('/tmp/fx').filter(f=>f.startsWith('.master')),[]);
  execFileSync('unzip',['-tq',r.zip]);const man=JSON.parse(execFileSync('unzip',['-p',r.zip,'masterlive.json']));
  assert.equal(man.bpm,92);assert.deepEqual(man.tracks.map(t=>t.type),['click','cues','mt','mt']);assert.equal(man.markers.length,3);
  // WAV identico ao que o Reaper gerou (sem perda)
  global.zipOk=r.zip;
});
test('reaper: trecho selecionado desloca os markers',async()=>{
  const s={...await E.reaper.inspect('/tmp/fx/Canção de Teste.rpp'),src:'reaper'};
  const r=await run(s,{...base,mp3:false,title:'Trecho',bpm:92,sig:'4/4',markers:[{t:0,name:'fora'},{t:s.sel[0],name:'A'},{t:s.sel[0]+3,name:'B'}],range:'sel',tracks:s.tracks.slice(0,1)},cb());
  const man=JSON.parse(execFileSync('unzip',['-p',r.zip,'masterlive.json']));assert.deepEqual(man.markers,[{t:0,name:'A'},{t:3,name:'B'}]);assert(man.offset<.01||man.offset>2.6,man.offset);
});
test('conversao 24 bits sem perda, 16/32f, mono, reamostragem',async()=>{
  const {convert}=require('../audio');
  wav('/tmp/fx/a.wav',{sec:1.3,amp:.9});const r=await convert({src:'/tmp/fx/a.wav',wav:'/tmp/fx/b.wav'});assert(fs.readFileSync('/tmp/fx/a.wav').equals(fs.readFileSync('/tmp/fx/b.wav')));assert(r.peak<.91);
  wav('/tmp/fx/a.wav',{sec:1,bits:32,float:true,amp:1.5,ch:1,rate:44100});const q=await convert({src:'/tmp/fx/a.wav',wav:'/tmp/fx/b.wav',mp3:'/tmp/fx/b.mp3',rate:48000});assert.equal(q.rate,48000);assert.equal(probe('/tmp/fx/b.wav').channels,1);assert.equal(probe('/tmp/fx/b.mp3').sample_rate,'48000');
  wav('/tmp/fx/a.wav',{sec:1,bits:32,float:true,amp:1.5});assert((await convert({src:'/tmp/fx/a.wav',wav:'/tmp/fx/b.wav'})).clip>0);
  wav('/tmp/fx/a.wav',{sec:1,rate:96000});await convert({src:'/tmp/fx/a.wav',mp3:'/tmp/fx/b.mp3'});assert(Math.abs(probe('/tmp/fx/b.mp3').duration-1)<.1,'mp3 96k');
});
for(const mode of ['new','old'])test('pro tools '+mode,async()=>{
  const port=31500+(mode==='old'),sv=await pts.start(mode,port);process.env.MB_PTSL='127.0.0.1:'+port;
  try{
    const s={...await E.protools.inspect(),src:'protools'};
    assert.deepEqual(s.tracks.map(t=>[t.name,t.on]),[['Click',true],['Guitarra',true],['Baixo',false],['Piano',true],['Reverb',false]]);assert.deepEqual(s.markers.map(m=>[m.name,m.t]),[['Intro',0],['Verso',10.435]]);
    const o={...base,title:'PT',bpm:120,sig:'4/4',markers:s.markers,source:'Out 1-2',range:'all',tracks:s.tracks.filter(t=>t.on)};
    const r=await run(s,o,cb());assert.equal(r.tracks,3);assert.deepEqual([...sv.solo],['Guitarra'],'solo restaurado');assert.equal(sv.st.sel.in_time,'0');
    sv.st.fail='Piano';await assert.rejects(run(s,{...o,title:'Falha'},cb()),/Piano.*Disk full/);assert.deepEqual([...sv.solo],['Guitarra'],'solo restaurado apos erro');assert(!fs.existsSync(D+'/Falha'));
    let k=0;await assert.rejects(run(s,{...o,title:'Canc'},cb({cancelled:()=>++k>2})),/cancelado/);assert(!fs.existsSync(D+'/Canc'));
  }finally{sv.stop()}
});
test('pro tools fechado',async()=>{process.env.MB_PTSL='127.0.0.1:31999';await assert.rejects(E.protools.inspect(),/não respondeu/)});
test('logic: acha Logic Pro X e Logic Pro',async()=>{
  process.env.MB_APPS='/tmp/fx/Apps';for(const [n,id,v] of [['Logic Pro X','com.apple.logic10','10.4.8'],['Logic Pro','com.apple.logic10','10.7.9'],['Logic Pro 9','com.apple.logic.pro','9.1.8'],['Logic Pro Falso','com.x','11.0']]){const d=`/tmp/fx/Apps/${n}.app/Contents`;fs.mkdirSync(d,{recursive:true});fs.writeFileSync(d+'/Info.plist',`<?xml version="1.0"?><plist><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleShortVersionString</key><string>${v}</string></dict></plist>`)}
  assert.deepEqual((await E.logic.find()).map(a=>a.name),['Logic Pro 10.7.9','Logic Pro X 10.4.8']);
});
const D8=require('../detect');
test('logic pro x: nomes, grupos e exportacao',async()=>{const X=(await E.logic.find())[1];
  fs.writeFileSync('/tmp/fx/open','#!/bin/sh\necho "$2" > /tmp/fx/opened\n',{mode:0o755});process.env.MB_OPEN='/tmp/fx/open';process.env.MB_TICK='10';
  const P='/tmp/fx/Minha Música.logicx/Alternatives/000';fs.mkdirSync(P,{recursive:true});
  fs.writeFileSync(P+'/MetaData.plist','<?xml version="1.0"?><plist><dict><key>BeatsPerMinute</key><real>74.5</real><key>SongKey</key><string>E</string><key>SongGenderKey</key><string>minor</string><key>SongSignatureNumerator</key><integer>6</integer><key>SongSignatureDenominator</key><integer>8</integer></dict></plist>');
  const oldOsa=process.env.MB_OSASCRIPT;process.env.MB_OSASCRIPT=path.join(__dirname,'logic-sim.js');const sim=x=>fs.writeFileSync('/tmp/fx/sim.json',JSON.stringify({log:[],front:false,...x}));
  const N=['Bumbo','Caixa','Violão','Voz','Voz','Click','Aux vazio'];sim({names:N,extra:true});
  process.env.MB_PS='/Applications/Logic Pro X.app/Contents/MacOS/Logic Pro X\n/usr/bin/x';
  const d=await D8.detect(async()=>null);assert.equal(d.logic.title,'Minha Música');assert.equal(d.logic.file,'/tmp/fx/Minha Música.logicx');assert.equal(d.logic.app,'/Applications/Logic Pro X.app');
  await E.logic.openProject('/tmp/fx/Minha Música.logicx',X);assert.match(fs.readFileSync('/tmp/fx/opened','utf8'),/Logic Pro X\.app/);await E.logic.waitOpen(X,cb());
  const s={...await E.logic.inspect('/tmp/fx/Minha Música.logicx','',X),src:'logic'};assert.deepEqual([s.title,s.bpm,s.sig,s.key,s.later],['Minha Música',74.5,'6/8','Em',true]);assert.deepEqual(s.tracks.map(t=>t.name),N);
  let clip='antes';const sent=[],c=cb({clip:{read:()=>clip,write:t=>clip=t},deliver:(m,f)=>sent.push([m,f.map(x=>fs.existsSync(x))])});
  const r=await run(s,{...base,by:'group',mp3:false,pack:false,send:true,title:s.title,bpm:s.bpm,sig:s.sig,markers:[],groups:['Coral'],tracks:withCat(s.tracks).map(t=>t.id===4?{...t,cat:'c:Coral'}:t)},c);
  assert.deepEqual(fs.readdirSync(r.dir).sort(),['Grupos','Sem grupo']);assert.deepEqual(fs.readdirSync(r.dir+'/Grupos/WAV').sort(),['Bateria.wav','Click.wav','Coral.wav','Violão.wav','Voz.wav']);assert.deepEqual(fs.readdirSync(r.dir+'/Sem grupo'),['Minha Música - Extra.wav']);
  assert.deepEqual(r.missing,['Aux vazio']);const [m,ok]=sent[0];assert(ok.every(Boolean));assert.deepEqual(m.tracks.map(t=>[t.name,t.type]),[['Bateria','mt'],['Violão','mt'],['Voz','mt'],['Click','click'],['Coral','mt']]);assert.equal(m.source,'logic:/tmp/fx/Minha Música.logicx');assert.equal(m.dur,2);
  sim({names:[]});assert.equal(await E.logic.inspect('/x','T',X),null);sim({names:N,extra:true});
  const raw=fs.mkdtempSync('/tmp/fx/raw'),g=await E.logic.grab('/tmp/fx/Minha Música.logicx','',raw,c.clip,c,X);assert.equal(g.tracks.length,7);assert(g.tracks[0].file);process.env.MB_OSASCRIPT=oldOsa;
});
test('Logic: comando de tela executado de verdade no simulador',async()=>{
  const old=process.env.MB_OSASCRIPT;process.env.MB_OSASCRIPT=path.join(__dirname,'logic-sim.js');const X=(await E.logic.find())[1],N=['Bumbo','Violão','Voz','Click','Aux vazio'];
  const go=async(x,man=[])=>{fs.writeFileSync('/tmp/fx/sim.json',JSON.stringify({names:N,log:[],front:false,...x}));const s={...await E.logic.inspect('/tmp/fx/Minha Música.logicx','',X),src:'logic'};assert.deepEqual(s.tracks.map(t=>t.name),N);
    const c=cb({clip:{read:()=>'antes',write:t=>{const j=JSON.parse(fs.readFileSync('/tmp/fx/sim.json'));j.clip=t;fs.writeFileSync('/tmp/fx/sim.json',JSON.stringify(j))}},manual:(d,w)=>{man.push(w);c.stop=true},cancelled:()=>c.stop});c.stop=false;
    const r=await run(s,{...base,by:'group',mp3:false,pack:false,title:'Sim',bpm:90,sig:'4/4',markers:[],tracks:withCat(s.tracks)},c);return{r,log:JSON.parse(fs.readFileSync('/tmp/fx/sim.json')).log}};
  for(const x of [{},{btn:'Export'},{semColar:true},{teimoso:1},{trava:4000},{item:'Todas las pistas como archivos de audio…',btn:'Guardar'},{item:'Outro nome'}]){const {r,log}=await go(x);assert.equal(r.tracks,4,JSON.stringify(x));assert(!log.some(l=>/ERRADO|FORA/.test(l)),log.join());assert(log.some(l=>/^foi para .*Master Bounce/.test(l)))}
  for(const [x,w] of [[{quebrado:true},/não abriu/],[{disabled:true},/desativado/],[{panel:true},/já havia/]]){const m=[];await assert.rejects(go(x,m),/cancelado/);assert.match(m[0],w)}
  assert.match(E.logic.LOG.join(),/busy/);process.env.MB_OSASCRIPT=old;
});
test('leitura dos cabecalhos do Logic (arvore simulada)',async()=>{
  const el=(role,desc,kids=[])=>{const f=()=>kids;f.description=()=>kids.map(k=>k.desc);f.role=()=>kids.map(k=>k.r);return{r:role,desc,uiElements:f}};
  const tree=el('AXWindow','',[el('AXGroup','toolbar',[el('AXButton','Mixer')]),el('AXGroup','Tracks',[el('AXSplitGroup','',[el('AXScrollArea','',[el('AXLayoutArea','Tracks header',[el('AXLayoutItem','Track 2 “Baixo”'),el('AXLayoutItem','Track 1 “Bateria "OH"”'),el('AXLayoutItem','Track 10 “Voz”'),el('AXButton','+')])])])])]);
  const f=new Function('Application',D8.TRACKS+';return run(["x"])'),A=()=>({processes:{whose:()=>()=>[{windows:()=>[tree]}]}});
  assert.deepEqual(JSON.parse(f(A)),['Bateria "OH"','Baixo','Voz']);
});
test('Logic: plano B pelos botoes Mute/Solo',async()=>{
  const mkEl=(r,desc,kids=[],o={})=>{const f=()=>kids;f.description=()=>kids.map(k=>k.desc);f.role=()=>kids.map(k=>k.r);f.title=()=>kids.map(k=>k.t||'');f.help=()=>kids.map(()=>'');f.value=()=>kids.map(k=>k.v||null);return{r,desc,uiElements:f,...o}};
  const hd=n=>mkEl('AXLayoutItem','item',[mkEl('AXCheckBox','Mute'),mkEl('AXCheckBox','Solo'),mkEl('AXSlider','volume'),mkEl('AXTextField','',[],{v:n})]);
  const tree=mkEl('AXWindow','',[mkEl('AXGroup','',[mkEl('AXScrollArea','',[mkEl('AXGroup','',[hd('Bumbo'),hd('Baixo'),hd('Voz')])])])]);
  const f=new Function('Application',D8.TRACKS+';return run(["x"])');assert.deepEqual(JSON.parse(f(()=>({processes:{whose:()=>()=>[{windows:()=>[tree]}]}}))),['Bumbo','Baixo','Voz']);
  const rep=await D8.report({versao:'x'});assert.match(rep,/Abertos/);
});
test('permissoes: separa Automacao de Acessibilidade e acha o .rpp pelo Spotlight',async()=>{
  const old=[process.env.MB_OSASCRIPT,process.env.MB_PS];process.env.MB_OSASCRIPT='/tmp/fx/osaerr';process.env.MB_PS='/Applications/REAPER.app/Contents/MacOS/REAPER';
  for(const [m,k] of [['execution error: Not authorized to send Apple events to System Events. (-1743)','auto'],['execution error: osascript is not allowed assistive access. (-1719)','ax'],['x','erro']]){fs.writeFileSync('/tmp/fx/osaerr',`#!/bin/sh\necho '${m}' >&2; exit 1\n`,{mode:0o755});assert.equal((await D8.detect(async()=>null)).denied,k)}
  fs.writeFileSync('/tmp/fx/osaerr',`#!/bin/sh\necho '[{"t":"Canção de Teste.rpp - REAPER v7","d":""}]'\n`,{mode:0o755});fs.writeFileSync('/tmp/fx/mdf','#!/bin/sh\necho "/tmp/fx/Canção de Teste.rpp"\n',{mode:0o755});process.env.MB_MDFIND='/tmp/fx/mdf';process.env.MB_REAPER_INI='/nada';
  assert.equal((await D8.detect(async()=>null)).reaper.file,'/tmp/fx/Canção de Teste.rpp');[process.env.MB_OSASCRIPT,process.env.MB_PS]=old;delete process.env.MB_REAPER_INI;
});
test('icones lidos do app instalado',async()=>{
  const A='/tmp/fx/IcoApps/Pro Tools.app/Contents';fs.mkdirSync(A+'/Resources',{recursive:true});fs.writeFileSync(A+'/Info.plist','<?xml version="1.0"?><plist><dict><key>CFBundleIconFile</key><string>PT Icon</string></dict></plist>');fs.writeFileSync(A+'/Resources/Doc.icns','doc');fs.writeFileSync(A+'/Resources/PT Icon.icns','certo');
  fs.writeFileSync('/tmp/fx/sips','#!/bin/sh\ncp "$6" "$8"\n',{mode:0o755});process.env.MB_SIPS='/tmp/fx/sips';const old=process.env.MB_APPS;process.env.MB_APPS='/tmp/fx/IcoApps';
  const p=await E.protools.find();assert.equal(p,'/tmp/fx/IcoApps/Pro Tools.app');assert.equal(Buffer.from((await D8.icon(p)).split(',')[1],'base64').toString(),'certo');assert.equal(await D8.icon('/nada.app'),'');process.env.MB_APPS=old;
});
test('reaper: reconhece o projeto aberto',async()=>{
  const ini='[REAPER]\nlastproject=/tmp/fx/Outro.rpp\n[Recent]\nrecent01=/tmp/fx/Canção de Teste.rpp\n';
  assert.deepEqual(D8.reaperFrom([{t:'Canção de Teste.rpp [modified] - REAPER v7.15 - EVALUATION',d:''}],ini),{title:'Canção de Teste',file:'/tmp/fx/Canção de Teste.rpp',dirty:true});
  assert.equal(D8.reaperFrom([{t:'[unsaved project] - REAPER v7.15',d:''}],ini).title,'');assert.equal(D8.reaperFrom([{t:'FX: x',d:''}],ini),null);
});
test('entrega: so aceita o app local, troca versao antiga e apaga ao confirmar',async()=>{
  fs.rmSync('/tmp/fx/box',{recursive:true,force:true});let got=null;const b=require('../outbox')('/tmp/fx/box',t=>got=t),port=await b.start(0);
  wav('/tmp/fx/a.wav',{sec:.5});const m={title:'A',source:'s:1',tracks:[{file:'a.wav',name:'a',type:'mt'}]};b.add(m,['/tmp/fx/a.wav']);b.add({...m,title:'B'},['/tmp/fx/a.wav']);assert.equal(b.ids().length,1);
  const http=require('http'),q=(p,h={},method='GET')=>new Promise(r=>http.request({host:'127.0.0.1',port,path:p,method,headers:{'user-agent':'x Electron/37',...h}},s=>{let n=0,t='';s.on('data',d=>{n+=d.length;t+=d});s.on('end',()=>r([s.statusCode,n,t]))}).end());
  assert.equal((await q('/songs',{'user-agent':'Chrome'}))[0],403);assert.equal((await q('/songs',{origin:'https://site.com'}))[0],403);assert.equal((await q('/songs',{host:'mau.com:'+port}))[0],403);
  const l=JSON.parse((await q('/songs'))[2]);assert.equal(l[0].title,'B');assert.equal((await q(`/songs/${l[0].id}/0`))[1],fs.statSync('/tmp/fx/a.wav').size);assert.equal((await q(`/songs/${l[0].id}/..%2f..%2fx`))[0],405);
  await q(`/songs/${l[0].id}/done`,{},'POST');assert.equal(got,'B');assert.equal(b.ids().length,0);b.stop();
});
test('categorias pelo nome',async()=>{for(const [n,c] of Object.entries({'Bumbo IN':'bat','Overs':'bat','Hi-hat':'bat','Tom 1':'bat','Bass Drum':'bat','Baixo DI':'baixo','Gtr L':'gtr','Violão Nylon':'vio','Viola':'cor','Conga':'perc','Pad':'syn','Sax alto':'met','Guitarra 2':'gtr','Teclado':'tec','Voz Lead':'voz','BV 1':'bv','Backing Tenor':'bv','Guia voz':'cues','Click':'click','Sax':'met','Efeitos':'fx','Automação':'out','Vocal guide':'cues','Órgão':'tec'}))assert.equal(Cats.cat(n),c,n)});
test('mixes: soma, grupos, nomes e 16 bits',async()=>{
  const {convert}=require('../audio');
  wav('/tmp/fx/m1.wav',{sec:1,amp:.3,f:100});wav('/tmp/fx/m2.wav',{sec:2,amp:.3,f:333,ch:1});
  await convert({srcs:['/tmp/fx/m1.wav','/tmp/fx/m2.wav'],wav:'/tmp/fx/mx.wav'});
  const A=fs.readFileSync('/tmp/fx/m1.wav'),B=fs.readFileSync('/tmp/fx/m2.wav'),M=fs.readFileSync('/tmp/fx/mx.wav');assert.equal(+probe('/tmp/fx/mx.wav').duration,2);
  for(const i of [0,777,30000,47999,48001,90000])for(const c of [0,1]){const x=(i<48000?A.readIntLE(44+(i*2+c)*3,3):0)+B.readIntLE(44+i*3,3);assert(Math.abs(M.readIntLE(44+(i*2+c)*3,3)-x)<=1,`amostra ${i}`)}
  await convert({src:'/tmp/fx/m1.wav',wav:'/tmp/fx/mo.wav',mono:true,bits:16});const p=probe('/tmp/fx/mo.wav');assert.equal(p.channels,1);assert.equal(p.codec_name,'pcm_s16le');
  const s={...await E.reaper.inspect('/tmp/fx/Canção de Teste.rpp'),src:'reaper'},tr=withCat(s.tracks.filter(t=>[0,1,2,6].includes(t.id)));
  const o={...base,title:'Mixes',bpm:92,sig:'4/4',markers:[],range:'all',tracks:tr,naming:'np',prints:[Cats.PRESETS[0],Cats.PRESETS[1],{name:'Só batera',names:['Bateria "seca"']}]};
  const c=cb(),r=await run(s,o,c);assert.deepEqual(fs.readdirSync(r.dir+'/Pistas/WAV'),['01 Click.wav','02 Guia voz.wav','03 Bateria seca.wav','04 Baixo.wav']);
  assert.deepEqual(fs.readdirSync(r.dir+'/Mixes/WAV').sort(),['Mixes - Instrumental.wav','Mixes - Só batera.wav']);assert.equal(r.mixes,2);assert.match(c.n.join(),/À capela/);
  const man=JSON.parse(execFileSync('unzip',['-p',r.zip,'masterlive.json']));assert.equal(man.tracks[0].file,'01 Click.wav');assert.equal(man.tracks[0].name,'Click');
});
test('mesmo inicio e mesmo fim, com marca de tempo e musica completa',async()=>{
  const d='/tmp/fx/desigual';fs.rmSync(d,{recursive:true,force:true});fs.mkdirSync(d);
  const bext=(f,sec)=>{const b=fs.readFileSync(f),x=Buffer.alloc(8+602);x.write('bext',0);x.writeUInt32LE(602,4);x.writeBigUInt64LE(BigInt(Math.round(sec*48000)),8+338);const o=Buffer.concat([b.subarray(0,36),x,b.subarray(36)]);o.writeUInt32LE(o.length-8,4);fs.writeFileSync(f,o)};
  wav(d+'/Bumbo.wav',{sec:3,amp:.2});wav(d+'/Baixo.wav',{sec:5,amp:.2});wav(d+'/Voz.wav',{sec:1,amp:.3,f:500});bext(d+'/Bumbo.wav',3600);bext(d+'/Baixo.wav',3600);bext(d+'/Voz.wav',3602);
  const s={...E.logic.fromFolder(d),src:'folder'},sent=[];const r=await run(s,{...base,by:'group',send:true,full:true,title:'Igual',bpm:100,sig:'4/4',markers:[],tracks:withCat(s.tracks)},cb({deliver:m=>sent.push(m)}));
  const all=execSync(`find "${r.dir}" -name "*.wav"`).toString().trim().split('\n');assert.equal(all.length,4);for(const f of all)assert.equal(+probe(f).duration,5,f);assert.equal(r.dur,5);assert.equal(sent[0].dur,5);assert.equal(sent[0].tracks.length,3,'a musica completa nao vai como faixa');
  for(const f of execSync(`find "${r.dir}" -name "*.mp3"`).toString().trim().split('\n'))assert(Math.abs(probe(f).duration-5)<.06);
  const v=fs.readFileSync(r.dir+'/Grupos/WAV/Voz.wav'),o=fs.readFileSync(d+'/Voz.wav'),h=44,bh=44+610;assert(v.subarray(h,h+2*48000*6).every(x=>x===0),'silencio antes');assert(v.subarray(h+2*48000*6,h+3*48000*6).equals(o.subarray(bh,bh+48000*6)),'audio no lugar, sem perda');assert(v.subarray(h+3*48000*6).every(x=>x===0));
});
test('mixes e fila no pro tools',async()=>{
  const sv=await pts.start('new',31502);process.env.MB_PTSL='127.0.0.1:31502';
  try{
    await assert.rejects(E.protools.openSession('/x/Outra.ptx'),/Feche a sess/);await E.protools.closeSession();assert.equal(sv.st.close.save_on_close,false);await E.protools.openSession('/x/Outra.ptx');assert.deepEqual(sv.st.opened,['/x/Outra.ptx']);
    const s={...await E.protools.inspect(),src:'protools'},r=await run(s,{...base,title:'PTmix',bpm:0,sig:'4/4',markers:[],source:'Out 1-2',range:'all',by:'group',tracks:withCat(s.tracks.filter(t=>t.on)),full:true},cb());
    assert.equal(r.mixes,1);assert.deepEqual(sv.st.solos,[['Guitarra'],['Piano'],['Click'],['Guitarra','Piano']]);assert.deepEqual(fs.readdirSync(r.dir+'/Grupos/WAV').sort(),['Click.wav','Guitarra.wav','Teclas.wav']);assert.deepEqual([...sv.solo],['Guitarra']);
  }finally{sv.stop()}
});
(async()=>{let bad=0;for(const [n,f] of T)try{await f();console.log('ok  ',n)}catch(e){bad++;console.log('FALHA',n,'\n',e)}process.exit(bad?1:0)})();
