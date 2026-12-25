// Entrega ao Master Live. As musicas esperam numa pasta; o Master Live busca em 127.0.0.1, grava no banco dele e confirma.
const fs=require('fs'),path=require('path'),http=require('http'),crypto=require('crypto');
const PORT=47811;
module.exports=function(dir,onDone){
  fs.mkdirSync(dir,{recursive:true});let seen=0,srv=null;
  const ids=()=>fs.readdirSync(dir).filter(d=>/^[0-9a-z]+$/.test(d)&&fs.existsSync(path.join(dir,d,'manifest.json'))).sort();
  const man=id=>JSON.parse(fs.readFileSync(path.join(dir,id,'manifest.json'),'utf8'));
  const rm=id=>fs.rmSync(path.join(dir,id),{recursive:true,force:true});
  for(const d of fs.readdirSync(dir))if(!fs.existsSync(path.join(dir,d,'manifest.json')))rm(d); // copia interrompida
  function add(m,files){ // files: caminhos na ordem de m.tracks
    const id=Date.now().toString(36)+crypto.randomBytes(3).toString('hex'),d=path.join(dir,id);fs.mkdirSync(d);
    try{files.forEach((f,i)=>fs.copyFileSync(f,path.join(d,String(i)),fs.constants.COPYFILE_FICLONE));
      const w=path.join(d,'manifest.tmp');fs.writeFileSync(w,JSON.stringify({...m,id}));fs.renameSync(w,path.join(d,'manifest.json'))}catch(e){rm(id);throw e}
    if(m.source)for(const o of ids())if(o!==id&&man(o).source===m.source)rm(o); // versao mais nova da mesma musica
    return id;
  }
  function start(port=PORT){
    return new Promise((ok,no)=>{srv=http.createServer((q,r)=>{
      const no2=c=>{r.writeHead(c);r.end()},o=q.headers.origin;
      // so o app: endereco local, pagina de arquivo e navegador Electron (paginas da web nao conseguem forjar)
      if(!/^127\.0\.0\.1:\d+$/.test(q.headers.host||'')||(o&&o!=='null'&&o!=='file://')||!/Electron\//.test(q.headers['user-agent']||''))return no2(403);
      const H={'access-control-allow-origin':o||'null','cache-control':'no-store'},u=q.url.split('?')[0].split('/').filter(Boolean);
      try{
        if(u[0]!=='songs')return no2(404);
        if(q.method==='GET'&&u.length===1){seen=Date.now();r.writeHead(200,{...H,'content-type':'application/json'});return r.end(JSON.stringify(ids().map(id=>({id,title:man(id).title}))))}
        if(!ids().includes(u[1]))return no2(404);
        if(q.method==='GET'&&u.length===2){r.writeHead(200,{...H,'content-type':'application/json'});return r.end(JSON.stringify(man(u[1])))}
        if(q.method==='GET'&&u.length===3&&/^\d{1,4}$/.test(u[2])){const f=path.join(dir,u[1],u[2]);if(!fs.existsSync(f))return no2(404);r.writeHead(200,{...H,'content-type':/mp3$/i.test(man(u[1]).tracks[+u[2]].file)?'audio/mpeg':'audio/wav','content-length':fs.statSync(f).size});return fs.createReadStream(f).on('error',()=>r.destroy()).pipe(r)}
        if(q.method==='POST'&&u[2]==='done'){const t=man(u[1]).title;rm(u[1]);r.writeHead(200,H);r.end('ok');return onDone&&onDone(t)}
        no2(405);
      }catch(e){no2(500)}
    });srv.on('error',no);srv.listen(port,'127.0.0.1',()=>ok(srv.address().port))});
  }
  return{add,ids,start,stop:()=>srv&&srv.close(),alive:()=>Date.now()-seen<15000,PORT};
};
