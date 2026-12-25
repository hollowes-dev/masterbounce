// Grupos das pistas e resolucao de grupos e mixes. Usado pela tela e pelo motor.
(function(root){
  const CATS=[['bat','Bateria','#f87171'],['perc','Percussão','#fca15a'],['baixo','Baixo','#fb923c'],['gtr','Guitarra','#34d399'],['vio','Violão','#a3e635'],['tec','Teclas','#60a5fa'],['syn','Synth e pads','#818cf8'],['cor','Cordas','#c084fc'],['met','Metais e sopros','#facc15'],['voz','Voz','#f472b6'],['bv','Backing vocal','#fb7185'],['fx','Efeitos e loops','#22d3ee'],['out','Outros','#a78bfa'],['click','Click','#e5e7eb'],['cues','Cues','#fbbf24']];
  const PAL=['#2dd4bf','#e879f9','#fdba74','#93c5fd','#bef264','#fda4af'];
  const all=custom=>CATS.concat((custom||[]).map((n,i)=>['c:'+n,n,PAL[i%PAL.length]]));
  const RX=[['click',/click|clique|metr[oô]nomo/i],['cues',/\bcues?\b|guia|guide/i],['bv',/back(ing|s)?\b|\bbvs?\b|\bbgv|\bcoro\b|tenor|soprano|contralto/i],['voz',/\bvo[zc]|\bvox|vocal|\blead v/i],
    ['perc',/perc|shaker|conga|cajon|cajón|pandeir|tamb|bong|surdo|zabumba|tri[aâ]ngulo|clap/i],['bat',/bater|drum|kick|bumbo|caixa|snare|\btom\b|toms|\btom ?\d|hat\b|hi-?hat|\bover|\boh\b|prato|cymbal|\broom/i],['baixo',/baixo|bass|\bsub\b/i],
    ['vio',/viol[aãoõ]+o\b|viol[oõ]es|acoustic|\bac ?g|nylon|a[cç]o\b|ukulele|cavaco|bandolim/i],['gtr',/gu?ita?r|\bgtr|\bslide\b/i],['met',/sax|trompete|trumpet|trombone|metais|brass|horn|flauta|flute|sopro/i],['cor',/string|cordas|violino|violin|viola\b|cello/i],['syn',/synth|\bpads?\b|\barp|\blead\b|pluck/i],['tec',/tecl|piano|key|[oó]rg[aã]o|organ|rhodes|wurli/i],['fx',/\bfx\b|efeito|loop|riser|impact|sweep|\bsfx/i]];
  const cat=n=>{n=String(n).normalize('NFC');for(const [k,r] of RX)if(r.test(n))return k;return'out'};
  const G=['click','cues'],PRESETS=[{name:'Instrumental',not:['voz','bv']},{name:'À capela',cats:['voz','bv']},{name:'Sem bateria',not:['bat']},{name:'Sem baixo',not:['baixo']},{name:'Sem guitarra',not:['gtr']}];
  function groups(tracks,custom){const out=[];for(const [k,n] of all(custom)){const ids=tracks.filter(t=>t.cat===k).map(t=>t.id);if(ids.length)out.push({cat:k,name:n,ids,type:G.includes(k)?k:'mt'})}return out}
  function resolve(prints,tracks){
    const out=[],empty=[];
    for(const p of prints){const ids=tracks.filter(t=>p.names?p.names.includes(t.name):p.not?!G.includes(t.cat)&&!p.not.includes(t.cat):p.cats.includes(t.cat)).map(t=>t.id);
      ids.length?out.push({name:p.name,ids}):empty.push(p.name)}
    return{out,empty};
  }
  const api={CATS,all,cat,PRESETS,groups,resolve};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Cats=api;
})(this);
