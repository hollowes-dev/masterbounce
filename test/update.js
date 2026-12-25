const {_electron}=require('playwright-core'),path=require('path'),fs=require('fs'),http=require('http'),assert=require('assert'),rel=require('../release');
(async()=>{
  const root=path.join(__dirname,'..'),src='/tmp/updsrc',out='/tmp/updout',ud='/tmp/ud2';for(const d of [src,out,ud])fs.rmSync(d,{recursive:true,force:true});
  fs.mkdirSync(src);for(const f of fs.readdirSync(root))if(!/node_modules|test|assets/.test(f))fs.cpSync(path.join(root,f),path.join(src,f),{recursive:true});
  fs.writeFileSync(src+'/ui/index.html',fs.readFileSync(src+'/ui/index.html','utf8').replace('Fazer bounce','Fazer bounce NOVO'));console.log('pacote',rel(src,out,'2.9.0','Nota um\nNota dois'));
  http.createServer((q,r)=>{try{r.end(fs.readFileSync(out+q.url.split('?')[0]))}catch(e){r.statusCode=404;r.end()}}).listen(8199);
  const env={...process.env,MB_UPDATE_URL:'http://127.0.0.1:8199/',MB_REAPER:path.join(__dirname,'REAPER'),MB_AFCONVERT:path.join(__dirname,'afconvert'),MB_OSASCRIPT:'/bin/false',MB_PS:'',MB_SEC:'5',MB_OPEN:'/bin/true',MB_PORT:'47899'},err=[];
  const go=async f=>{const app=await _electron.launch({args:['--no-sandbox','--user-data-dir='+ud,root],env,executablePath:require('electron')}),w=await app.firstWindow();w.on('pageerror',e=>err.push(e.message));await w.waitForFunction(()=>typeof cfg==='object'&&cfg.version,null,{timeout:15000});await w.evaluate(()=>document.getElementById('splash')&&document.getElementById('splash').click());await w.waitForTimeout(900);try{await f(w,app)}finally{await app.close()}};
  await go(async w=>{await w.waitForFunction(()=>!document.getElementById('upd').hidden,null,{timeout:15000});console.log(await w.textContent('#updT'),'|',await w.textContent('#ver'));await w.click('#updN');await w.waitForTimeout(200);await w.screenshot({path:'/tmp/u1.png'});await w.click('#newsOk');const r=await w.evaluate(()=>mb.call('updGet'));assert.equal(r.ok.state,'ready',JSON.stringify(r))});
  await go(async w=>{assert.equal(await w.evaluate(()=>cfg.version),'2.9.0');assert.match(await w.textContent('#go'),/NOVO/);assert(!fs.existsSync(ud+'/update/booting'),'inicio confirmado');
    await w.evaluate(async()=>{await mb.call('cfg',{dest:'/tmp/fx/upd'});cfg.dest='/tmp/fx/upd';await load('reaper','/tmp/fx/Canção de Teste.rpp');if(!on('mp3'))flip('mp3');await bounce()});const t=await w.textContent('#say');console.log('BOUNCE NA VERSAO ATUALIZADA:',t);assert.match(t,/grupos \+ música completa/)});
  // versao quebrada: volta sozinha para a embutida
  const f=ud+'/update/current/main.js',m=ud+'/update/current/meta.json',j=JSON.parse(fs.readFileSync(m));fs.writeFileSync(f,'x(');j.files['main.js']=require('crypto').createHash('sha256').update('x(').digest('hex');fs.writeFileSync(m,JSON.stringify(j));
  const p=require('child_process').spawn(require('electron'),['--no-sandbox','--user-data-dir='+ud,root],{env,stdio:'ignore',detached:true});await new Promise(r=>setTimeout(r,4000));try{process.kill(-p.pid)}catch(e){}require('child_process').spawnSync('pkill',['-f','user-data-dir='+ud]);await new Promise(r=>setTimeout(r,1500));
  assert(!fs.existsSync(ud+'/update/current'),'descartou a quebrada');await go(async w=>assert.equal(await w.evaluate(()=>cfg.version),require('../package.json').version));
  // arquivo adulterado
  fs.writeFileSync(out+'/master-bounce-2.9.0.json.gz','lixo');await go(async w=>{await w.evaluate(()=>mb.call('updCheck'));const r=await w.evaluate(()=>mb.call('updGet'));assert.match(r.ok.msg,/não confere/)});
  console.log('ATUALIZADOR OK',err);process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
