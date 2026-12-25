const {nativeImage,app,BrowserWindow,ipcMain,dialog,shell,clipboard,systemPreferences,Menu}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os');
const {run,E}=require('./job');const {icon,detect,procs,report,run:sh}=require('./detect');let box=null;const {UserError,Cancelled}=require('./util');
let win,ses=null,stop=false,fin=false,busy=false,grabDir=null,qLogic=null;
const cfgFile=()=>path.join(app.getPath('userData'),'config.json');
const cfg=()=>{try{return JSON.parse(fs.readFileSync(cfgFile(),'utf8'))}catch(e){return{}}};
const send=(k,v)=>win&&!win.isDestroyed()&&win.webContents.send('ev',k,v);
const drop=()=>{if(grabDir)fs.rmSync(grabDir,{recursive:true,force:true});grabDir=null};
const set=(src,s)=>{ses={...s,src};return ses};
const H={
  async cfg(v){if(v)fs.writeFileSync(cfgFile(),JSON.stringify({...cfg(),...v}));const c=cfg();return{dest:path.join(app.getPath('music'),'Master Bounce'),...c,version:global.MB.upd.version,seen:c.seen}},
  async queue(){
    const r=await dialog.showOpenDialog(win,{title:'Projetos para a fila',buttonLabel:'Pôr na fila',properties:['openFile','multiSelections'],filters:[{name:'Projetos',extensions:['rpp','RPP','ptx','logicx','logic']}]});if(r.canceled)return null;
    const f=r.filePaths.map(p=>({file:p,src:/\.rpp$/i.test(p)?'reaper':/\.ptx$/i.test(p)?'protools':'logic',name:path.basename(p).replace(/\.[^.]+$/,'')}));
    if(f.some(x=>x.src==='logic')){const apps=await E.logic.find();if(!apps.length)throw new UserError('Não encontrei o Logic neste Mac.');for(const a of apps)if(await E.logic.running(a))throw new UserError('Salve e feche o Logic antes de usar a fila: ela abre e encerra o Logic a cada projeto, sem salvar.');
      qLogic=apps[0];if(apps.length>1){const q=await dialog.showMessageBox(win,{type:'question',message:'Em qual Logic a fila deve abrir os projetos?',buttons:[...apps.map(a=>a.name),'Cancelar'],cancelId:apps.length,defaultId:0});if(q.response===apps.length)return null;qLogic=apps[q.response]}}
    return f},
  async done(src){ // fecha o que a fila abriu
    if(src==='protools')await E.protools.closeSession();if(src==='logic'&&qLogic)await E.logic.quit(qLogic)},
  async endQueue(){qLogic=null},
  async load(src,file,auto){
    if(src==='reaper'){
      if(!file){const d=(await detect(async()=>null)).reaper;if(d&&d.file)file=d.file}
      if(!file){const r=await dialog.showOpenDialog(win,{title:'Projeto do Reaper',properties:['openFile'],filters:[{name:'Projeto do Reaper',extensions:['rpp','RPP']}]});if(r.canceled)return null;file=r.filePaths[0]}
      return set(src,await E.reaper.inspect(file))}
    if(src==='protools'){if(file)await E.protools.openSession(file);return set(src,await E.protools.inspect())}
    if(src==='folder'){
      if(!file){const r=await dialog.showOpenDialog(win,{title:'Pasta com os áudios exportados',properties:['openDirectory']});if(r.canceled)return null;file=r.filePaths[0]}
      return set(src,E.logic.fromFolder(file))}
    if(src==='logic'){
      const first=file==='export-first';if(first)file='';
      const cur=(await detect(async()=>null)).logic,apps=await E.logic.find();
      if(!file&&!cur){const r=await dialog.showOpenDialog(win,{title:'Projeto do Logic Pro',properties:['openFile','openDirectory'],filters:[{name:'Projeto do Logic',extensions:['logicx','logic']}]});if(r.canceled)return null;file=r.filePaths[0]}
      ax();
      const running=(await procs()).logic;let lg=qLogic||apps.find(a=>a.path===running)||apps[0];
      if(!qLogic&&!running&&apps.length>1){const q=await dialog.showMessageBox(win,{type:'question',message:'Em qual Logic este projeto deve abrir?',buttons:[...apps.map(a=>a.name),'Cancelar'],cancelId:apps.length,defaultId:0});if(q.response===apps.length)return null;lg=apps[q.response]}
      if(!lg)throw new UserError('Não encontrei o Logic Pro X nem o Logic Pro neste Mac. Instale-o na pasta Aplicativos e tente de novo.');
      if(file&&!(cur&&cur.file===file)){await E.logic.openProject(file,lg);await E.logic.waitOpen(lg,{cancelled:()=>stop})}
      const pf=file||cur.file,tt=file?'':cur.title;
      drop();if(!first){const s=await E.logic.inspect(pf,tt,lg);if(s)return set(src,s);if(auto)throw new UserError(`O Logic está com "${tt}" aberto. Clique no cartão do Logic para exportar as pistas e depois dizer o grupo de cada uma.`)}
      const raw=fs.mkdtempSync(path.join(app.getPath('music'),'Master Bounce Logic '));
      try{const s=await E.logic.grab(pf,tt,raw,clip,dawCb(),lg);grabDir=raw;win.focus();return set(src,s)}
      catch(e){fs.rmSync(raw,{recursive:true,force:true});throw e}}
  },
  async bounce(o){
    if(ses.src==='logic'&&ses.later){ax();o.rawBase=app.getPath('music')}
    const note=t=>send('note',t);if(ses.src==='reaper'){const d=(await detect(async()=>null)).reaper;if(d&&d.dirty&&d.file===ses.file)note('O projeto tinha mudanças não salvas no Reaper: o bounce usou a última versão salva.')}
    return run(ses,o,{...dawCb(),deliver:(m,f)=>box.add(m,f),progress:p=>{send('progress',p);win.setProgressBar(p>=1?-1:p)},phase:p=>send('phase',p),track:(id,st,x)=>send('track',{id,st,...x}),note}).finally(()=>{win.setProgressBar(-1);if(ses.src==='logic')win.focus()}).then(async r=>{if(r.sent)r.live=await wake();return r})},
  async icons(){const rp=await E.reaper.find(),lg=(await E.logic.find())[0],pt=await E.protools.find(),o={};
    for(const [k,p] of [['reaper',rp&&rp.replace(/\/Contents\/MacOS\/[^/]*$/,'')],['protools',pt],['logic',lg&&lg.path]])if(p)o[k]=await icon(p)||await nativeImage.createThumbnailFromPath(p,{width:256,height:256}).then(i=>i.isEmpty()?'':i.toDataURL(),()=>'');return o},
  async detect(){const d=await detect(E.protools.session);d.trusted=process.platform!=='darwin'||systemPreferences.isTrustedAccessibilityClient(false);return d},
  // a permissao fica presa a versao antiga do app: apaga o registro e pede de novo
  async updState(){return global.MB.upd.state},async updCheck(){return global.MB.upd.check()},async updGet(){return global.MB.upd.download()},
  async updApply(){if(busy)throw new UserError('Espere o bounce terminar para atualizar.');app.relaunch();app.exit(0)},
  async updSite(){shell.openExternal('https://github.com/hollowes-dev/masterbounce')},
  async ready(){global.MB.upd.ready()},
  async axFix(){if(process.platform!=='darwin')return;for(const s of ['Accessibility','AppleEvents'])try{await sh('/usr/bin/tccutil',['reset',s,'br.masterlive.bounce'],8000)}catch(e){}systemPreferences.isTrustedAccessibilityClient(true);shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility')},
  async autoFix(){if(process.platform!=='darwin')return;try{await sh('/usr/bin/tccutil',['reset','AppleEvents','br.masterlive.bounce'],8000)}catch(e){}},
  async restart(){app.relaunch();app.exit(0)},
  async diag(){const f=path.join(app.getPath('desktop'),'Master Bounce diagnostico.txt');fs.writeFileSync(f,await report({versao:global.MB.upd.version+' (instalador '+app.getVersion()+')',macOS:process.getSystemVersion(),chip:process.arch,acessibilidade:process.platform==='darwin'?systemPreferences.isTrustedAccessibilityClient(false):'?',local:app.getAppPath()}));shell.showItemInFolder(f);return f},
  async pick(){const r=await dialog.showOpenDialog(win,{title:'Onde salvar',properties:['openDirectory','createDirectory']});return r.canceled?null:r.filePaths[0]},
  async show(p){shell.showItemInFolder(p)},
  async status(){return{reaper:!!await E.reaper.find(),protools:await E.protools.status(),logic:(await E.logic.find()).map(a=>a.name)}},
};
const clip={read:()=>clipboard.readText(),write:t=>clipboard.writeText(t)};
const dawCb=()=>({cancelled:()=>stop,finish:()=>fin,manual:(d,w)=>{win.show();send('manual',[d,w])},files:n=>send('files',n),clip});
function ax(){if(process.platform==='darwin'&&!systemPreferences.isTrustedAccessibilityClient(true))throw new UserError('Falta liberar o acesso: marque o Master Bounce em Preferências do Sistema, Segurança e Privacidade, Privacidade, Acessibilidade. Se ele já aparece marcado, tire-o da lista com o botão de menos e libere de novo.')}
// abre o Master Live em segundo plano quando ele esta fechado: e ele quem grava no banco
async function wake(){if(box.alive())return'open';try{await sh(process.env.MB_OPEN||'/usr/bin/open',['-g','-b','br.masterlive.app'],15000);return'opening'}catch(e){return'missing'}}
const LONG=['load','bounce'];
ipcMain.handle('call',async(_,k,...a)=>{
  if(!H[k])return{err:'?'};
  if(LONG.includes(k)){if(busy)return{err:'Já existe um trabalho em andamento.'};busy=true;stop=fin=false}
  try{return{ok:await H[k](...a)}}
  catch(e){if(e instanceof Cancelled)return{cancelled:true};if(!(e instanceof UserError))console.error(e);return{err:e instanceof UserError?e.message:e.code==='ENOENT'?'Arquivo não encontrado. Ele foi movido ou apagado?':e.code==='ENOSPC'?'O disco está cheio.':e.code==='EACCES'||e.code==='EPERM'?'Sem permissão para gravar ou ler nesta pasta.':'Algo deu errado: '+e.message}}
  finally{if(LONG.includes(k))busy=false}
});
ipcMain.on('stop',()=>{stop=true});ipcMain.on('finish',()=>{fin=true});
const upd=global.MB.upd;app.on('second-instance',()=>{if(win){win.restore();win.focus()}});
app.whenReady().then(async()=>{
  box=require('./outbox')(path.join(app.getPath('userData'),'entregas'),t=>send('stored',t));try{await box.start(+process.env.MB_PORT||undefined)}catch(e){console.error(e)}
  win=new BrowserWindow({width:1320,height:840,minWidth:1120,minHeight:680,backgroundColor:'#15161b',titleBarStyle:'hiddenInset',trafficLightPosition:{x:16,y:22},webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,sandbox:true}});
  win.loadFile(path.join(__dirname,'ui/index.html'));upd.on(x=>send('upd',x));if(!process.env.MB_NOUPD)upd.start();win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  if(process.platform==='darwin')Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Master Bounce',submenu:[{role:'about',label:'Sobre o Master Bounce'},{type:'separator'},{role:'hide',label:'Ocultar'},{role:'quit',label:'Encerrar'}]},{label:'Editar',submenu:[{role:'undo',label:'Desfazer'},{role:'redo',label:'Refazer'},{type:'separator'},{role:'cut',label:'Cortar'},{role:'copy',label:'Copiar'},{role:'paste',label:'Colar'},{role:'selectAll',label:'Selecionar tudo'}]},{label:'Janela',submenu:[{role:'minimize',label:'Minimizar'},{role:'togglefullscreen',label:'Tela cheia'}]}]));
  win.on('close',e=>{if(busy&&dialog.showMessageBoxSync(win,{type:'question',buttons:['Continuar o bounce','Encerrar'],defaultId:0,cancelId:0,message:'O bounce ainda está em andamento.'})===0)e.preventDefault();else stop=true});
});
app.on('window-all-closed',()=>{drop();app.quit()});
