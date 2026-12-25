// Atualizacao remota, no mesmo modelo do Master Live: le latest.json, avisa, baixa quando o usuario pede e troca o conteudo no proximo inicio.
// O .app instalado nao muda, entao a permissao de Acessibilidade continua valendo.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const okVer=v=>typeof v==='string'&&/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(v);
const cmp=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;return 0};
const rm=p=>{try{fs.rmSync(p,{recursive:true,force:true})}catch(e){}},sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const okPath=n=>/^[\w.-]+(\/[\w.-]+)*$/.test(n)&&!n.split('/').some(x=>x==='..'||x==='.'||x==='node_modules');
module.exports=function(o){ // {dir, version, shell, url}
  const cur=path.join(o.dir,'current'),nxt=path.join(o.dir,'next'),tmp=path.join(o.dir,'tmp'),boot=path.join(o.dir,'booting');
  let running=o.version,st={state:'idle'},busy=false,man=null,cb=()=>{};fs.mkdirSync(o.dir,{recursive:true});
  const setSt=s=>{st=s;try{cb(s)}catch(e){}return s},count=()=>{try{return parseInt(fs.readFileSync(boot,'utf8'),10)||0}catch(e){return 0}};
  function valid(d){try{const m=JSON.parse(fs.readFileSync(path.join(d,'meta.json'),'utf8'));
    if(!okVer(m.version)||(m.shell||1)>o.shell||!m.files['main.js'])return null;
    for(const [n,h] of Object.entries(m.files))if(!okPath(n)||sha(fs.readFileSync(path.join(d,n)))!==h)return null;return{dir:d,version:m.version,notes:m.notes||''}}catch(e){return null}}
  function prepare(){ // antes de abrir a janela: devolve a pasta a usar, ou null para a embutida
    if(count()>=2){rm(cur);rm(boot)} // dois inicios seguidos sem terminar: descarta a atualizacao
    if(valid(nxt)){rm(cur);try{fs.renameSync(nxt,cur)}catch(e){}}else rm(nxt);rm(tmp);
    const c=valid(cur);if(c&&cmp(c.version,o.version)>0){fs.writeFileSync(boot,String(count()+1));running=c.version;return c}
    rm(cur);rm(boot);running=o.version;return null}
  const fail=()=>{rm(cur);rm(boot);running=o.version};
  async function get(u,max){const r=await fetch(u,{headers:{'user-agent':'MasterBounce/'+running,'cache-control':'no-cache'},signal:AbortSignal.timeout(60000)});if(!r.ok)throw new Error('o servidor respondeu '+r.status);const b=Buffer.from(await r.arrayBuffer());if(b.length>max)throw new Error('arquivo grande demais');return b}
  async function check(){
    if(busy)return st;busy=true;
    try{
      const m=JSON.parse((await get(o.url+'latest.json?t='+Date.now(),1e5)).toString('utf8')),notes=String(m.notes||'').slice(0,1200);
      if(!okVer(m.version)||!/^[\w.-]+$/.test(m.file||'')||!/^[0-9a-f]{64}$/.test(m.sha256||''))throw new Error('latest.json inválido');
      if(cmp(m.version,running)<=0)return setSt({state:'uptodate',version:running});
      if((m.shell||1)>o.shell)return setSt({state:'needinstall',version:m.version,notes});
      const s=valid(nxt);if(s&&cmp(s.version,m.version)>=0)return setSt({state:'ready',version:s.version,notes:s.notes});
      man={...m,notes};return setSt({state:'available',version:m.version,notes});
    }catch(e){return setSt({state:'error',msg:e.message||String(e)})}finally{busy=false}
  }
  async function download(){
    if(!man)await check();if(!man||busy)return st;busy=true;setSt({state:'downloading',version:man.version});
    try{
      const b=await get(o.url+man.file,2e7);if(sha(b)!==man.sha256)throw new Error('o arquivo baixado não confere');
      const files=JSON.parse(zlib.gunzipSync(b,{maxOutputLength:6e7}).toString('utf8')),meta={version:man.version,shell:man.shell||1,notes:man.notes,files:{}};
      rm(tmp);fs.mkdirSync(tmp,{recursive:true});
      for(const [n,d] of Object.entries(files)){if(!okPath(n))throw new Error('pacote inválido');const x=Buffer.from(d,'base64');fs.mkdirSync(path.dirname(path.join(tmp,n)),{recursive:true});fs.writeFileSync(path.join(tmp,n),x);meta.files[n]=sha(x)}
      fs.writeFileSync(path.join(tmp,'meta.json'),JSON.stringify(meta));if(!valid(tmp))throw new Error('pacote incompleto');
      rm(nxt);fs.renameSync(tmp,nxt);return setSt({state:'ready',version:man.version,notes:man.notes});
    }catch(e){rm(tmp);return setSt({state:'error',msg:e.message||String(e),retry:true,version:man.version})}finally{busy=false}
  }
  return{prepare,fail,check,download,ready:()=>rm(boot),get state(){return st},get version(){return running},on:f=>{cb=f},start(){setTimeout(check,4000);setInterval(()=>{if(!['ready','downloading','available'].includes(st.state))check()},36e5)}};
};
