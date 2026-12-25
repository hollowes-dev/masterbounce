// Gera a pasta de atualizacao: node release.js destino "nota 1\nnota 2"
const fs=require('fs'),path=require('path'),zlib=require('zlib'),crypto=require('crypto');
const L=['main.js','preload.js','job.js','util.js','audio.js','zip.js','detect.js','outbox.js','ptsl.proto','engines','ui'],files={};
const add=(root,p)=>{const f=path.join(root,p);if(fs.statSync(f).isDirectory())for(const x of fs.readdirSync(f).sort())add(root,p+'/'+x);else files[p]=fs.readFileSync(f).toString('base64')};
module.exports=(root,out,version,notes)=>{for(const k in files)delete files[k];L.forEach(p=>add(root,p));const b=zlib.gzipSync(JSON.stringify(files),{level:9}),file=`master-bounce-${version}.json.gz`;fs.mkdirSync(out,{recursive:true});let prev='';try{prev=JSON.parse(fs.readFileSync(path.join(out,'latest.json'),'utf8')).file}catch(e){}for(const f of fs.readdirSync(out))if(/^master-bounce-.*\.gz$/.test(f)&&f!==prev)fs.unlinkSync(path.join(out,f));
  fs.writeFileSync(path.join(out,file),b);fs.writeFileSync(path.join(out,'latest.json'),JSON.stringify({version,shell:1,notes,file,sha256:crypto.createHash('sha256').update(b).digest('hex')},null,1));return b.length};
if(require.main===module)console.log(module.exports(__dirname,process.argv[2],require('./package.json').version,process.argv[3].replace(/\\n/g,'\n')),'bytes');
