// Casca do app: escolhe entre o conteudo embutido e o atualizado. Aumente SHELL so quando esta casca, os modulos ou o Electron mudarem.
const {app}=require('electron'),path=require('path'),Module=require('module');
const SHELL=1,URL0=process.env.MB_UPDATE_URL||'https://raw.githubusercontent.com/hollowes-dev/masterbounce/main/';
process.env.NODE_PATH=path.join(__dirname,'node_modules');Module._initPaths(); // o conteudo atualizado usa os modulos embutidos (vale para os workers tambem)
const upd=require('./updater')({dir:path.join(app.getPath('userData'),'update'),version:app.getVersion(),shell:SHELL,url:URL0});
global.MB={upd,shell:SHELL};
if(!app.requestSingleInstanceLock())app.exit(0);
else{
  let c=null;try{c=upd.prepare()}catch(e){}
  if(c)try{require(path.join(c.dir,'main.js'))}catch(e){console.error(e);upd.fail();app.relaunch();app.exit(0)}
  else require('./main.js');
}
