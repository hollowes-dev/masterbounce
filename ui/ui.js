const NEWS="Novo subtítulo na abertura: Stems Organizer & Audio Integration.";
const $=i=>document.getElementById(i),mk=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e};
const SRC=[['reaper','Reaper','R','#ea580c','#7c3aed','Projeto aberto ou arquivo .rpp'],['protools','Pro Tools','PT','#0ea57a','#1d7fd1','Sessão aberta'],['logic','Logic Pro / Pro X','L','#e0356b','#f59e0b','Projeto aberto ou arquivo'],['folder','Pasta de áudios','WAV','#2f5bd0','#12b0a0','Pistas já exportadas']];
const TG=['full','send','wav','mp3','pack','skip','mono'],SL=['rate','kbps','bits','naming','by'];
let S=null,busy=false,src=null,cfg={},last=null,lock=false;
const say=(t,c)=>{$('say').textContent=t;$('say').className=c||''};
const secColor=n=>/intro/i.test(n)?'#2dd4bf':/pr[eé]/i.test(n)?'#f472b6':/vers/i.test(n)?'#8b5cf6':/refr|coro|chorus/i.test(n)?'#3b82f6':/ponte|bridge/i.test(n)?'#f59e0b':/final|outro/i.test(n)?'#9ca3af':'#35d07f';
const groups=()=>Cats.all(cfg.groups),grp=k=>groups().find(c=>c[0]===k)||Cats.CATS.find(c=>c[0]==='out'),trkColor=t=>grp(t.cat)[2],byGroup=()=>$('by').value!=='track',GH={};
const fmt=t=>{const m=Math.floor(t/60),s=t-m*60;return m+':'+s.toFixed(2).padStart(5,'0')},unf=v=>{const m=String(v).trim().replace(',','.').match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);return m?(+m[1]||0)*60+ +m[2]:null};
const num=v=>+String(v).replace(',','.')||0,db=p=>p>0?(20*Math.log10(p)).toFixed(1).replace('.',',')+' dB':'';
for(const x of ['4/4','3/4','2/4','6/8','9/8','12/8','4/8','5/4','7/8'])$('sig').append(mk('option','',x));
for(const [k,n,ini,a,b,d] of SRC){const c=mk('button','card');c.id='s_'+k;c.style.setProperty('--c1',a);c.style.setProperty('--c2',b);c.setAttribute('aria-pressed','false');const s=mk('small','',d);c.append(mk('i','',ini),mk('b','',n),s);c.onclick=e=>load(k,k==='logic'&&e.altKey?'export-first':undefined);$('src').append(c)}

function setBusy(b){busy=b;document.body.classList.toggle('busy',b);$('go').classList.toggle('run',b);$('goT').textContent=b?'Cancelar':'Fazer bounce';ghost();count()}
function ghost(t,f){$('ghost').hidden=!t;$('ghost').textContent=t||'';$('ghost').onclick=f||null}
function count(){const n=S?S.tracks.filter(t=>t.on).length:0;$('sCount').textContent=n;$('sOf').textContent=n===1?'pista':'pistas';$('go').disabled=!busy&&(!n||!['wav','mp3','pack','send'].some(on));$('sBpm').textContent=$('bpm').value||'--';$('sSig').textContent=S?$('sig').value:'--'}
async function load(k,file,auto){
  while(polling&&!auto)await new Promise(r=>setTimeout(r,60));if(busy)return;setBusy(true);document.querySelectorAll('.card').forEach(c=>c.setAttribute('aria-pressed',c.id==='s_'+k));
  document.documentElement.style.setProperty('--p',0);
  say({reaper:'Lendo o projeto do Reaper…',protools:'Conectando ao Pro Tools…',logic:'Lendo as pistas do Logic… Se ele começar a exportar, não use o teclado nem o mouse até a janela de exportação sumir.',folder:'Lendo a pasta…'}[k]);
  const r=await mb.call('load',k,file,auto);setBusy(false);
  if(r.ok){S=r.ok;S.tracks.forEach(t=>{const m=(cfg.mem||{})[memKey(t.name)];t.cat=m&&groups().some(g=>g[0]===m)?m:Cats.cat(t.name)});S.key0=sesKey(k,S);src=k;fill();const x=S.notes.join(' ');say(`${S.title}: ${S.tracks.length} pistas. `+'Confira o grupo de cada uma e clique em Fazer bounce. '+x)}
  else{document.querySelectorAll('.card').forEach(c=>c.setAttribute('aria-pressed',c.id==='s_'+src));if(r.err)say(r.err,'err');else say(r.cancelled?'Cancelado.':S?S.title:'Escolha de onde vem a música.')}
}
function fill(){
  const c=SRC.find(x=>x[0]===src);document.body.style.setProperty('--a',c[3]);document.body.style.setProperty('--b',c[4]);
  $('title').value=S.title;$('artist').value='';$('key').value=S.key||'';$('bpm').value=S.bpm||'';
  if(![...$('sig').options].some(o=>o.value===S.sig))$('sig').append(mk('option','',S.sig));$('sig').value=S.sig;
  const o=$('srcOpt');o.replaceChildren();
  if(src==='reaper'||src==='protools'){
    const l=mk('label','','Trecho'),s=mk('select');s.id='range';s.append(new Option('Música inteira','all'));const q=new Option(S.sel?`Seleção (${fmt(S.sel[0])} a ${fmt(S.sel[1])})`:'Sem seleção na linha do tempo','sel');q.disabled=!S.sel;s.append(q);l.append(s);o.append(l)}
  if(src==='protools'){const l=mk('label','','Saída principal'),s=mk(S.sources.length?'select':'input');s.id='source';
    if(S.sources.length){s.append(...S.sources.map(x=>new Option(x,x)));if(S.sources.includes(cfg.source))s.value=cfg.source}else{s.placeholder='Ex.: Out 1-2';s.value=cfg.source||''}
    s.onchange=()=>{cfg.source=s.value;mb.call('cfg',{source:s.value})};l.append(s);o.append(l)}
  if(src==='reaper'){const b=mk('button','tg');b.id='master';b.append(mk('b','','Passar pelo canal master'));b.setAttribute('aria-pressed',!!cfg.master);b.onclick=()=>flip('master');o.append(b)}
  drawMarks();drawTracks();count();
}
function drawMarks(){
  const b=$('marks');b.replaceChildren();
  if(!S||!S.markers.length)return b.append(mk('div','empty',S?'Nenhum marker no projeto. Adicione as partes, ou deixe assim para o Master Live detectar ao importar.':'As partes da música aparecem aqui.'));
  S.markers.sort((x,y)=>x.t-y.t).forEach(m=>{const d=mk('div','mk');d.style.setProperty('--c',secColor(m.name));
    const n=mk('input');n.value=m.name;n.setAttribute('aria-label','Nome da parte');n.oninput=()=>{m.name=n.value;d.style.setProperty('--c',secColor(n.value))};
    const t=mk('input','t');t.value=fmt(m.t);t.setAttribute('aria-label','Início');t.onchange=()=>{const v=unf(t.value);if(v!==null)m.t=v;drawMarks()};
    const x=mk('button','','×');x.setAttribute('aria-label','Remover parte');x.onclick=()=>{S.markers=S.markers.filter(z=>z!==m);drawMarks()};d.append(n,x,t);b.append(d)});
}
$('addM').onclick=()=>{if(!S)return;const l=S.markers[S.markers.length-1],bar=60/(num($('bpm').value)||120)*(parseInt($('sig').value)||4);S.markers.push({t:l?l.t+8*bar:0,name:l?'Parte '+(S.markers.length+1):'Intro'});drawMarks();$('marks').scrollLeft=1e6};
const memKey=n=>String(n).toLowerCase().trim(),sesKey=(k,x)=>k+':'+(x.file||x.title||'');
function setCat(t,k){t.cat=k;S.touched=true;cfg.mem={...cfg.mem,[memKey(t.name)]:k};const e=Object.entries(cfg.mem);if(e.length>800)cfg.mem=Object.fromEntries(e.slice(-800));mb.call('cfg',{mem:cfg.mem});byGroup()?drawTracks():t.upd();count()}
function drawTracks(){
  const b=$('list'),y=b.scrollTop;b.replaceChildren();for(const k in GH)delete GH[k];b.classList.toggle('grouped',byGroup());
  if(!S)return b.append(mk('div','empty','Abra a sessão no Logic, no Reaper ou no Pro Tools. As pistas aparecem aqui sozinhas, e você diz a que grupo cada uma pertence.'));
  const row=t=>{const r=mk('div','tr');t.el=r;r.style.setProperty('--d',Math.min(4,t.depth||0));
    const c=mk('button','ck');c.setAttribute('role','checkbox');c.setAttribute('aria-label','Incluir '+t.name);const upd=()=>{c.setAttribute('aria-checked',t.on);r.classList.toggle('off',!t.on);r.style.setProperty('--c',trkColor(t));head(t.cat)};c.onclick=()=>{S.touched=true;t.on=!t.on;if(t.on)family(t).forEach(x=>{x.on=false;x.upd()});upd();count()};t.upd=upd;
    const n=mk('div','nm'),i=mk('input');i.value=t.name;i.setAttribute('aria-label','Nome da pista');i.oninput=()=>{S.touched=true;t.name=i.value;upd()};n.append(i);
    const s=mk('select');s.setAttribute('aria-label','Grupo de '+t.name);s.append(...groups().map(c=>new Option(c[1],c[0])));s.value=t.cat;s.onchange=()=>setCat(t,s.value);
    const w=mk('canvas','wv'),st=mk('div','st',t.muted?'Mudo':t.kind||'');t.wv=w;t.st=st;
    r.append(c,mk('i'),n,s,w,st);return r};
  if(byGroup())for(const [k,name,color] of groups()){const l=S.tracks.filter(t=>t.cat===k);if(!l.length)continue;
    const h=mk('div','gh');h.style.setProperty('--c',color);const g=GH[k]={el:h,small:mk('small'),wv:mk('canvas','wv'),st:mk('div','st')};
    h.append(mk('span'),mk('i'),mk('b','',name),g.small,g.wv,g.st);b.append(h,...l.map(row))}
  else b.append(...S.tracks.map(row));
  S.tracks.forEach(t=>t.upd());b.scrollTop=y;
}
function head(k){const g=GH[k];if(!g)return;const l=S.tracks.filter(t=>t.cat===k),n=l.filter(t=>t.on).length;g.small.textContent=n===l.length?(n===1?'1 pista':n+' pistas'):`${n} de ${l.length}`;g.el.style.opacity=n?1:.5}
$('newGrp').onclick=()=>{$('grpForm').hidden=!$('grpForm').hidden;if(!$('grpForm').hidden)$('grpName').focus()};
$('grpForm').onsubmit=e=>{e.preventDefault();const n=$('grpName').value.trim();if(!n)return;if(groups().some(g=>g[1].toLowerCase()===n.toLowerCase()))return say('Já existe um grupo com esse nome.','err');
  cfg.groups=(cfg.groups||[]).concat(n);mb.call('cfg',{groups:cfg.groups});$('grpName').value='';$('grpForm').hidden=true;drawTracks();drawCats();say(`Grupo "${n}" criado. Ele já aparece na lista de grupos de cada pista.`)};
function wave(t,peaks,p){const c=t.wv,d=devicePixelRatio||1,W=c.width=c.clientWidth*d,H=c.height=c.clientHeight*d,g=c.getContext('2d');g.fillStyle=getComputedStyle(t.el).getPropertyValue('--c')||'#35d07f';
  if(!peaks){g.globalAlpha=.25;g.fillRect(0,H/2-d,W,2*d);g.globalAlpha=1;g.fillRect(0,H/2-d,W*p,2*d);return}
  const n=Math.floor(W/(3*d));for(let i=0;i<n;i++){const v=Math.max(.03,Math.pow(peaks[Math.floor(i/n*peaks.length)],.7));g.fillRect(i*3*d,H/2-v*H/2,2*d,v*H)}}
// pasta e filhas nao saem juntas: a pasta ja contem o som das filhas
const kids=t=>{const i=S.tracks.indexOf(t),o=[];if(src!=='reaper')return o;for(let j=i+1;j<S.tracks.length&&S.tracks[j].depth>t.depth;j++)o.push(S.tracks[j]);return o};
const family=t=>kids(t).concat(S.tracks.filter(x=>kids(x).includes(t)));
const stat=(t,x,c)=>{t.st.textContent=x;t.st.className='st '+(c||'')};
const on=k=>$(k).getAttribute('aria-pressed')==='true',flip=k=>{$(k).setAttribute('aria-pressed',!on(k));cfg[k]=on(k);mb.call('cfg',{[k]:on(k)});count()};
for(const k of TG)$(k).onclick=()=>flip(k);
$('all').onclick=()=>{if(S){S.tracks.forEach(t=>{t.on=!kids(t).length;t.upd()});count()}};$('none').onclick=()=>{if(S){S.tracks.forEach(t=>{t.on=false;t.upd()});count()}};
$('bpm').oninput=$('sig').onchange=count;for(const k of SL)$(k).onchange=()=>{cfg[k]=$(k).value;mb.call('cfg',{[k]:$(k).value});if(k==='by')drawTracks()};
$('dest').onclick=async()=>{const r=await mb.call('pick');if(r.ok){cfg.dest=r.ok;mb.call('cfg',{dest:r.ok});dest()}};const dest=()=>{$('dest').textContent=cfg.dest.split('/').slice(-2).join(' / ');$('dest').title=cfg.dest};
$('go').onclick=()=>{if(busy){halt=true;mb.stop();say('Cancelando…');return}bounce()};
let halt=false;
async function bounce(){
  if(busy){mb.stop();say('Cancelando…');return}
  const bpm=$('bpm').value.trim();if(bpm&&!(num(bpm)>0))return say('O BPM precisa ser um número.','err');
  setBusy(true);document.documentElement.style.setProperty('--p',0);S.tracks.forEach(t=>{t.peaks=null;stat(t,t.on&&!byGroup()?'Na fila':t.muted?'Mudo':t.kind||'');if(t.on&&!byGroup())wave(t,null,0)});for(const k in GH){GH[k].peaks=null;const a=S.tracks.some(t=>t.on&&t.cat===k);stat(GH[k],a?'Na fila':'');if(a)wave(GH[k],null,0)}
  say(src==='reaper'?'O Reaper está renderizando em segundo plano…':src==='protools'?`O Pro Tools está fazendo o bounce, ${byGroup()?'um grupo':'uma pista'} por vez. Não mexa na sessão.`:S.later?'O Logic vai exportar as pistas. Não use o teclado nem o mouse até a janela de exportação sumir.':'Convertendo…');
  const extra=[];lock=extra;
  const r=await mb.call('bounce',{title:$('title').value.trim(),artist:$('artist').value.trim(),key:$('key').value.trim(),bpm:num(bpm),sig:$('sig').value,markers:S.markers.map(m=>({t:m.t,name:m.name})),tracks:S.tracks.filter(t=>t.on).map(t=>({id:t.id,name:t.name,cat:t.cat,type:t.cat==='click'||t.cat==='cues'?t.cat:'mt'})),
    wav:on('wav'),mp3:on('mp3'),pack:on('pack'),kbps:+$('kbps').value,rate:+$('rate').value,dest:cfg.dest,range:$('range')?$('range').value:'all',master:$('master')?on('master'):false,source:$('source')?$('source').value:'',skipSilent:on('skip'),by:$('by').value,send:on('send'),full:on('full'),groups:cfg.groups||[],mono:on('mono'),bits:+$('bits').value,naming:$('naming').value,prints:mixes()});
  setBusy(false);
  if(r.ok)S.done=true;
  if(r.ok){const o=r.ok,p=[`${[o.by==='group'?(o.tracks===1?'1 grupo':o.tracks+' grupos'):(o.tracks===1?'1 pista':o.tracks+' pistas'),o.mixes-(o.full?1:0)&&(o.mixes-(o.full?1:0)===1?'1 mix':o.mixes-(o.full?1:0)+' mixes'),o.full&&'música completa'].filter(Boolean).join(' + ')} em ${$('title').value}${o.tracks+o.mixes>1?', todos com o mesmo início e fim':''} (${fmt(o.dur).replace(/\..*/,'')}, ${o.rate/1000} kHz).`];
    if(o.silent.length)p.push(`${on('skip')?'Descartadas por estarem mudas':'Mudas'}: ${o.silent.join(', ')}.`);if(o.missing.length)p.push(`Não saíram: ${o.missing.join(', ')}.`);if(o.sent)p.push({open:'Enviando ao Master Live…',opening:'Abrindo o Master Live para guardar a música…',missing:'O Master Live não está neste Mac: a música fica guardada aqui e entra quando ele abrir.'}[o.live]);const cl=o.clip.concat(o.mixClip);if(cl.length)p.push(`Clipando: ${cl.join(', ')}.`);if(o.mixBad.length)p.push(`Mixes incompletas ou mudas: ${o.mixBad.join(', ')}.`);
    say(p.concat(extra).join(' '),o.missing.length||cl.length||o.mixBad.length?'':'ok');if(o.zip||o.dir)ghost('Mostrar no Finder',()=>mb.call('show',o.zip||o.dir))}
  else{for(const k in GH)stat(GH[k],'');S.tracks.forEach(t=>{if(t.on&&!t.st.classList.contains('ok'))stat(t,'')});document.documentElement.style.setProperty('--p',0);say(r.cancelled?'Bounce cancelado. Nada foi salvo.':r.err,r.err?'err':'')}
  return r;
}
// Mixes: definidas uma vez, valem para todos os projetos
const custom=()=>cfg.custom||[],defs=()=>Cats.PRESETS.concat(custom()),mixes=()=>defs().filter(p=>(cfg.mixOn||[]).includes(p.name));
function drawMixes(){
  $('chips').replaceChildren(...defs().map(p=>{const onn=(cfg.mixOn||[]).includes(p.name),c=mk('span','chip');c.dataset.on=onn;const b=mk('button','',p.name);b.setAttribute('aria-pressed',onn);b.title=p.names?p.names.join(', '):p.not?'Tudo menos click e cues'+p.not.map(k=>', '+grp(k)[1]).join(''):p.cats.map(k=>grp(k)[1]).join(', ');
    b.onclick=()=>{cfg.mixOn=onn?cfg.mixOn.filter(x=>x!==p.name):(cfg.mixOn||[]).concat(p.name);mb.call('cfg',{mixOn:cfg.mixOn});drawMixes();count()};c.append(b);
    if(custom().includes(p)){const x=mk('button','','×');x.setAttribute('aria-label','Apagar '+p.name);x.onclick=()=>{cfg.custom=custom().filter(q=>q!==p);cfg.mixOn=(cfg.mixOn||[]).filter(q=>q!==p.name);mb.call('cfg',{custom:cfg.custom,mixOn:cfg.mixOn});drawMixes();count()};c.append(x)}return c}));
}
function drawCats(){$('mixCats').replaceChildren();for(const [k,n,c] of groups()){const b=mk('button','',n);b.type='button';b.dataset.k=k;b.style.setProperty('--c',c);b.setAttribute('aria-pressed','false');b.onclick=()=>b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');$('mixCats').append(b)}}
const form=v=>{$('mixForm').hidden=!v;if(v)$('mixName').focus()};
$('newMix').onclick=()=>form($('mixForm').hidden);$('mixNo').onclick=()=>form(false);
$('mixSel').onclick=()=>{const v=$('mixSel').getAttribute('aria-pressed')!=='true';if(v&&!S)return say('Abra um projeto para escolher pistas.','err');$('mixSel').setAttribute('aria-pressed',v);$('mixForm').classList.toggle('names',v)};
$('mixForm').onsubmit=e=>{e.preventDefault();const name=$('mixName').value.trim(),sel=$('mixSel').getAttribute('aria-pressed')==='true',cats=[...$('mixCats').children].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.k),names=sel?S.tracks.filter(t=>t.on).map(t=>t.name):null;
  if(!name)return say('Dê um nome para a mix.','err');if(defs().some(p=>p.name.toLowerCase()===name.toLowerCase()))return say('Já existe uma mix com esse nome.','err');if(!(sel?names:cats).length)return say('Escolha os grupos ou as pistas da mix.','err');
  cfg.custom=custom().concat(sel?{name,names}:{name,cats});cfg.mixOn=(cfg.mixOn||[]).concat(name);mb.call('cfg',{custom:cfg.custom,mixOn:cfg.mixOn});
  $('mixName').value='';[...$('mixCats').children].forEach(b=>b.setAttribute('aria-pressed','false'));if(sel)$('mixSel').click();form(false);drawMixes();count();say(`Mix "${name}" criada.`)};
// Fila: abre cada projeto, usa a selecao automatica e as opcoes de entrega atuais, e segue mesmo se um falhar
async function runQueue(list){
  halt=false;queueing=true;const ok=[],bad=[];let dir=null;
  for(let i=0;i<list.length&&!halt;i++){const q=list[i];document.title=`Fila ${i+1} de ${list.length}`;
    await load(q.src,q.file);let r=null;const opened=!!S&&src===q.src&&S.queued===undefined&&!S.done&&!$('say').classList.contains('err');
    if(opened&&!halt){S.queued=true;r=S.tracks.some(t=>t.on)?await bounce():{err:'nenhuma pista marcada'}}
    if(r&&r.ok){ok.push(q.name);dir=r.ok.dir}else if(!halt)bad.push(`${q.name} (${(r&&r.err)||$('say').textContent})`);
    if(opened||q.src==='logic'){const d=await mb.call('done',q.src);if(d.err)bad.push(`fechar ${q.name}: ${d.err}`)}}
  await mb.call('endQueue');queueing=false;if(S)S.done=true;document.title='Master Bounce';
  say(`Fila ${halt?'interrompida':'concluída'}: ${ok.length} de ${list.length} ${list.length===1?'projeto pronto':'projetos prontos'}.${bad.length?' Falharam: '+bad.join('; '):''}`,bad.length?'err':'ok');if(dir)ghost('Mostrar no Finder',()=>mb.call('show',dir));
}
$('queue').onclick=async()=>{if(busy)return;const r=await mb.call('queue');if(r.err)return say(r.err,'err');if(r.ok)runQueue(r.ok)};
mb.on((k,v)=>{
  if(k==='progress')document.documentElement.style.setProperty('--p',v);
  if(k==='phase'&&v==='conv'&&src!=='folder'&&src!=='logic')say('Pistas recebidas. Convertendo…');
  if(k==='upd')return updDraw(v);
  if(k==='note'&&lock)lock.push(v);
  if(k==='files'&&v){say(`${v} ${v===1?'arquivo recebido':'arquivos recebidos'} do Logic. Aguardando o fim da exportação…`);ghost('O Logic já terminou',()=>mb.finish())}
  if(k==='manual')say(`A exportação automática parou: ${v[1]}. No Logic, use File > Export > All Tracks as Audio Files, aperte Cmd+Shift+G, cole (o caminho da pasta já está copiado), Enter e Salvar. Eu continuo daqui.`,'err');
  if(k==='stored')return say('"'+v+'" já está no banco do Master Live.','ok');
  if(k==='track'){const t=v.cat?GH[v.cat]:S.tracks.find(x=>x.id===v.id);if(!t)return;
    if(v.st==='run')stat(t,'Gravando…');if(v.st==='raw')stat(t,'Recebida');if(v.st==='missing')stat(t,'Não saiu','bad');
    if(v.st==='conv'){stat(t,Math.round(v.p*100)+'%');wave(t,null,v.p)}
    if(v.st==='silent'){wave(t,null,0);stat(t,'Muda','warn')}
    if(v.st==='ok'){wave(t,v.peaks);t.peaks=v.peaks;stat(t,v.clip?'Clipou':db(v.peak),v.clip?'bad':'ok')}}
});
addEventListener('resize',()=>S&&S.tracks.concat(Object.values(GH)).forEach(t=>t.peaks&&t.st.textContent&&wave(t,t.peaks)));
addEventListener('dragover',e=>e.preventDefault());addEventListener('drop',e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(!f||busy)return;const p=mb.path(f);if(/\.rpp$/i.test(p))load('reaper',p);else if(/\.logicx?$/i.test(p))load('logic',p);else load('folder',p)});
// Atualizacao: avisa, baixa quando o usuario pede e reinicia
let later='',U=null;
function updDraw(u){U=u;const show=['available','downloading','ready','needinstall'].includes(u.state)||u.retry;$('ver').textContent=`Versão ${cfg.version||''}`+({checking:' · procurando…',uptodate:' · está em dia',error:' · não consegui procurar atualização'}[u.state]||(show&&u.version?` · nova ${u.version}`:' · procurar atualização'));
  $('upd').hidden=!show||later===u.version+u.state;if(!show)return;
  $('updT').textContent={available:`Nova versão ${u.version} do Master Bounce`,downloading:`Baixando a versão ${u.version}…`,ready:`Versão ${u.version} pronta`,needinstall:`A versão ${u.version} precisa do instalador novo`,error:`Não consegui baixar: ${u.msg}`}[u.state];
  $('updGo').textContent={ready:'Reiniciar agora',needinstall:'Abrir o site',error:'Tentar de novo',downloading:'Baixando…'}[u.state]||'Baixar e instalar';$('updGo').disabled=u.state==='downloading';$('updN').hidden=!u.notes}
$('updGo').onclick=async()=>{if(U.state==='needinstall')return mb.call('updSite');if(U.state==='ready'){const r=await mb.call('updApply');if(r.err)say(r.err,'err');return}
  const r=await mb.call('updGet');if(r.ok&&r.ok.state==='ready'&&!busy)mb.call('updApply')};
$('updX').onclick=()=>{later=U.version+U.state;$('upd').hidden=true};
const news=(v,n)=>{$('newsT').textContent='Novidades da versão '+v;$('newsL').replaceChildren(...n.split('\n').filter(Boolean).map(x=>mk('li','',x)));$('news').hidden=false;$('newsOk').focus()};
$('updN').onclick=()=>news(U.version,U.notes);$('newsOk').onclick=()=>{$('news').hidden=true};
$('ver').onclick=async()=>{$('ver').textContent=`Versão ${cfg.version} · procurando…`;later='';const r=await mb.call('updCheck');if(r.ok)updDraw(r.ok)};
// Reconhece a sessao aberta e carrega as pistas sozinho. Nao troca uma sessao em que o usuario ja mexeu.
let polling=false,queueing=false,asked='',failed='';
$('diag').onclick=async()=>{if(busy)return;say('Lendo o que o app consegue ver da DAW. Pode levar um minuto…');const r=await mb.call('diag');say(r.ok?'Diagnóstico gravado na sua Mesa: "Master Bounce diagnostico.txt".':r.err,r.ok?'ok':'err')};
function access(r){ // devolve true quando falta permissao
  const daw=r.running.logic||r.running.reaper,k=!daw?'':!r.trusted||r.denied==='ax'?'ax':r.denied==='auto'?'auto':'';
  if(k===asked)return!!k;
  if(!k){if(asked){asked='';ghost();if(!S)say('Permissão liberada. Procurando a sessão aberta…','ok')}return false}
  asked=k;
  if(k==='ax'){say('O macOS não está deixando o Master Bounce ler a DAW, mesmo que ele apareça marcado em Acessibilidade: a permissão ficou presa à versão anterior. Clique em Corrigir permissão, marque o app de novo na janela que abrir e reinicie o app.','err');
    ghost('Corrigir permissão',async()=>{await mb.call('axFix');say('Marque o Master Bounce na lista de Acessibilidade. Se ele não estiver lá, use o botão + e escolha o app na pasta Aplicativos. Depois clique em Reiniciar.');ghost('Reiniciar',()=>mb.call('restart'))})}
  else{say('Falta permitir que o Master Bounce fale com o System Events. Clique em Pedir de novo e responda OK na janela do macOS.','err');ghost('Pedir de novo',async()=>{await mb.call('autoFix');asked=''})}
  return true;
}
async function poll(){
  if(busy||queueing||polling)return;polling=true;
  try{
    const r=(await mb.call('detect')).ok;if(!r||busy||queueing)return;
    const names=['reaper','protools','logic'];
    for(const k of names)$('s_'+k).querySelector('small').textContent=r[k]&&r[k].title?`Aberto: ${r[k].title}`:r.running[k]?'Aberto, sem projeto salvo':SRC.find(x=>x[0]===k)[5];
    if(access(r)&&!r.protools)return;
    const open=['logic','protools','reaper'].filter(k=>r[k]&&r[k].title&&(k!=='reaper'||r[k].file)).sort((a,b)=>(b===src)-(a===src));if(!open.length)return;
    const k=open[0],key=sesKey(k,r[k]);
    if(failed===key||(S&&(S.key0===key||(!S.done&&(S.touched||src!==k)))))return;
    await load(k,k==='reaper'?r[k].file:undefined,true);failed=S&&S.key0===key?'':key;
  }finally{polling=false}
}
(async()=>{cfg=(await mb.call('cfg')).ok;for(const k of TG)if(k in cfg)$(k).setAttribute('aria-pressed',cfg[k]);for(const k of SL)if(cfg[k])$(k).value=cfg[k];dest();drawMixes();drawCats();drawMarks();drawTracks();count();
  mb.call('ready');updDraw((await mb.call('updState')).ok||{state:'idle'});if(cfg.seen!==cfg.version){if(cfg.seen||cfg.dest0){const go=()=>document.getElementById('splash')?setTimeout(go,300):news(cfg.version,NEWS);go()}mb.call('cfg',{seen:cfg.version,dest0:1})}
  mb.call('icons').then(r=>{for(const k in r.ok||{})if(r.ok[k]){const i=mk('img');i.alt='';i.src=r.ok[k];i.onload=()=>$('s_'+k).querySelector('i').replaceChildren(i)}});
  const r=await mb.call('status');if(r.ok){const d=(k,t)=>SRC.find(x=>x[0]===k)[5]=$('s_'+k).querySelector('small').textContent=t;if(!r.ok.reaper)d('reaper','Não encontrado neste Mac');d('logic',r.ok.logic.length?r.ok.logic.join(', '):'Não encontrado neste Mac')}
  for(;;){try{await poll()}catch(e){console.error(e)}await new Promise(r=>setTimeout(r,3000))}})();
