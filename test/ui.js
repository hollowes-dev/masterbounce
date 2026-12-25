const {_electron}=require('playwright-core'),path=require('path'),fs=require('fs');
(async()=>{
  for(const d of ['/tmp/ud','/tmp/mlhome','/tmp/fx/ui'])fs.rmSync(d,{recursive:true,force:true});fs.mkdirSync('/tmp/mlhome');
  fs.writeFileSync('/tmp/fx/names.json',JSON.stringify(['Bumbo','Caixa','Overs','Violão','Voz','Click']));fs.writeFileSync('/tmp/fx/rtitle','Canção de Teste.rpp - REAPER v7.15');
  fs.writeFileSync('/tmp/fx/osa2','#!/bin/sh\ncase "$*" in *AXDocument*cockos*) printf \'[{"t":"%s","d":""}]\' "$(cat /tmp/fx/rtitle)";; *) echo "[]";; esac\n',{mode:0o755});fs.writeFileSync('/tmp/fx/reaper.ini','recent01=/tmp/fx/Canção de Teste.rpp\nrecent02=/tmp/fx/Segunda.rpp\n');
  fs.writeFileSync('/tmp/fx/Segunda.rpp',fs.readFileSync('/tmp/fx/Canção de Teste.rpp','utf8').replace('TEMPO 92','TEMPO 80'));
  const env={...process.env,MB_REAPER:path.join(__dirname,'REAPER'),MB_AFCONVERT:path.join(__dirname,'afconvert'),MB_OSASCRIPT:'/tmp/fx/osa2',MB_REAPER_INI:'/tmp/fx/reaper.ini',MB_PS:'/Applications/REAPER.app/Contents/MacOS/REAPER',MB_SEC:'20',MB_OPEN:'/bin/true'};
  const app=await _electron.launch({args:['--no-sandbox','--user-data-dir=/tmp/ud',path.join(__dirname,'..')],env,executablePath:require('electron')}),w=await app.firstWindow(),err=[];
  w.on('pageerror',e=>err.push('MB '+e.message));w.on('console',m=>m.type()==='error'&&err.push('MB '+m.text()));
  await w.evaluate(async()=>{await mb.call('cfg',{dest:'/tmp/fx/ui'})});await w.reload();await w.evaluate(()=>document.getElementById('splash').click());await w.waitForTimeout(900);
  await w.waitForFunction(()=>window.document.querySelectorAll('.gh').length>0,null,{timeout:15000});console.log('AUTO:',await w.textContent('#say'));
  await w.click('#newGrp');await w.fill('#grpName','Coral');await w.click('#grpForm .save');await w.selectOption('[aria-label="Grupo de Teclado"]','c:Coral');await w.click('[aria-label="Incluir Baixo"]');
  await w.waitForTimeout(300);await w.screenshot({path:'/tmp/s1.png'});
  await w.click('#go');await w.waitForFunction(()=>!busy,null,{timeout:60000});console.log('1:',await w.textContent('#say'));await w.waitForTimeout(300);await w.screenshot({path:'/tmp/s3.png'});
  const ml=await _electron.launch({args:['--no-sandbox','/tmp/mlapp'],env:{...process.env,HOME:'/tmp/mlhome',XDG_CONFIG_HOME:'/tmp/mlhome'},executablePath:require('electron')}),m=await ml.firstWindow();m.on('pageerror',e=>err.push('ML '+e.message));
  await m.waitForFunction(()=>songs.length===1&&cur&&tracks.length,null,{timeout:30000});await m.waitForTimeout(1500);
  const st=()=>m.evaluate(()=>songs.map(s=>({t:s.title,b:s.bpm,m:(s.markers||[]).map(x=>x.name),tr:s.tracks.map(t=>[t.name,t.type,+(t.vol||0).toFixed(2)]),ler:s.ler})));
  console.log('ML:',JSON.stringify(await st()));await w.waitForTimeout(300);console.log('AVISO:',await w.textContent('#say'));
  const v=await m.evaluate(async()=>{const t=tracks.find(x=>x.name==='Bateria');t.vol=.5;mix();saveSong();cur.markers[1].name='Verso editado';saveSong();return tracks.length});
  // tocando: nao pode importar; depois de parar, atualiza sem duplicar
  await m.evaluate(()=>start());await w.click('#go');await w.waitForFunction(()=>!busy,null,{timeout:60000});await m.waitForTimeout(5000);console.log('TOCANDO:',await m.evaluate(()=>[playing,document.getElementById('msg').textContent]),'fila',fs.readdirSync('/tmp/ud/entregas').length);
  await m.evaluate(()=>stop());await m.waitForTimeout(8000);console.log('DEPOIS:',JSON.stringify(await st()),'fila',fs.readdirSync('/tmp/ud/entregas').length,'arquivos',await m.evaluate(()=>tx('files','readonly',o=>o.count())));
  fs.writeFileSync('/tmp/fx/rtitle','Segunda.rpp [modified] - REAPER v7.15');await w.waitForFunction(()=>document.getElementById('title').value==='Segunda',null,{timeout:15000});console.log('TROCOU:',await w.textContent('#say'));
  await w.evaluate(()=>{S.markers=[]});await w.click('#go');await w.waitForFunction(()=>!busy,null,{timeout:60000});await m.waitForFunction(()=>songs.length===2,null,{timeout:20000});
  await m.evaluate(()=>openSong(songs[1]));await m.waitForTimeout(9000);console.log('SEM MARKERS:',JSON.stringify((await st())[1]));await m.screenshot({path:'/tmp/ml.png'});
  console.log('ERROS',err);await app.close();await ml.close();
})().catch(e=>{console.error(e);process.exit(1)});
