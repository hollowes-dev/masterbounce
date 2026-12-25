const fs=require('fs'),path=require('path');
const guess=n=>/click|clique|metr[oô]nomo/i.test(n)?'click':/\bcues?\b|guia|guide/i.test(n)?'cues':'mt';
const safe=n=>(String(n||'').normalize('NFC').replace(/[\/\\:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().replace(/^\.+/,'').replace(/[. ]+$/,'').slice(0,120))||'Sem nome';
function uniq(names){const seen=new Set();return names.map(n=>{const b=safe(n);let r=b,i=2;while(seen.has(r.toLowerCase()))r=`${b} ${i++}`;seen.add(r.toLowerCase());return r})}
function freeDir(base,name){let p=path.join(base,safe(name)),i=2;while(fs.existsSync(p))p=path.join(base,`${safe(name)} ${i++}`);return p}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
class UserError extends Error{}
class Cancelled extends Error{constructor(){super('Bounce cancelado.')}}
module.exports={guess,safe,uniq,freeDir,sleep,UserError,Cancelled};
