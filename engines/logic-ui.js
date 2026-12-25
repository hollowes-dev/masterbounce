// Passos de tela do Logic, em JavaScript para Automacao (mesma via que le as pistas). Cada passo devolve JSON e e conferido antes do proximo.
const COMMON=`
const SE=Application('System Events'),S=x=>x===null||x===undefined?'':String(x);
const proc=id=>{const l=SE.processes.whose({bundleIdentifier:id})();return l.length?l[0]:null};
const YES=/^(save|export|guardar|exportar|salvar|sichern|exportieren|enregistrer|exporter)$/i,NO=/^(cancel|cancelar|abbrechen|annuler)$/i;
const buttons=(el,dep)=>{let o=[],r=[],k=[];try{r=el.uiElements.role();k=el.uiElements()}catch(e){return o}
  r.forEach((x,i)=>{x=S(x);if(x==='AXButton'){let n='';try{n=S(k[i].name())}catch(e){}if(!n)try{n=S(k[i].title())}catch(e){}o.push([n.trim(),k[i]])}else if(dep>0&&/Group|Split|Sheet|Scroll/.test(x))o=o.concat(buttons(k[i],dep-1))});return o};
const docOf=w=>{try{return S(w.attributes.byName('AXDocument').value())}catch(e){return''}};
const titleOf=w=>{try{return S(w.name())}catch(e){return''}};
const panel=p=>{const c=[];for(const w of p.windows()){try{for(const s of w.sheets())c.push(s)}catch(e){}if(!docOf(w)&&!/ - (Tracks|Mixer|Pistas|Spuren|Pistes)/.test(titleOf(w)))c.push(w)}
  for(const el of c){const b=buttons(el,5);if(b.some(x=>NO.test(x[0]))&&b.some(x=>YES.test(x[0])))return{el,b}}return null};
const front=p=>{for(let i=0;i<20;i++){try{if(p.frontmost())return true;p.frontmost=true}catch(e){}delay(.2)}return false};
`;
const wrap=b=>COMMON+'function run(a){const p=proc(a[0]);if(!p)return JSON.stringify({st:"nologic"});'+b+'}';
// abre File > Export > All Tracks as Audio Files
const OPEN=wrap(`
  try{Application(a[0]).activate()}catch(e){}if(!front(p))return JSON.stringify({st:'nofront'});delay(.4);
  if(panel(p))return JSON.stringify({st:'busy'});
  const RX=/^(all tracks|todas las pistas|todas as (faixas|pistas)|toutes les pistes|alle spuren)\\b.*audio/i,seen=[];
  const bar=p.menuBars[0].menuBarItems();
  for(const mb of bar.slice(2,4)){let items=[];try{items=mb.menus[0].menuItems()}catch(e){continue}
    for(const mi of items){let sub=[];try{sub=mi.menus()}catch(e){}if(!sub.length)continue;let its=[];try{its=sub[0].menuItems()}catch(e){continue}
      for(const x of its){let n='';try{n=S(x.name())}catch(e){}if(!n)continue;if(/audio/i.test(n))seen.push(n);
        if(RX.test(n)){let en=true;try{en=x.enabled()}catch(e){}if(!en)return JSON.stringify({st:'disabled',seen});x.click();return JSON.stringify({st:'clicked',item:n})}}}}
  SE.keystroke('e',{using:['command down','shift down']});return JSON.stringify({st:'shortcut',seen});`);
const STATE=wrap(`
  const w=p.windows().map(x=>{let s='';try{s=S(x.subrole())}catch(e){}return[titleOf(x),s]}),g=panel(p);
  return JSON.stringify({st:'ok',panel:!!g,buttons:g?g.b.map(x=>x[0]).filter(Boolean):[],dialogs:w.filter(x=>x[1]==='AXDialog').length,wins:w})`);
// Ir para a pasta (Cmd+Shift+G), escreve o caminho e confirma
const GOTO=wrap(`
  const dir=a[1];if(!front(p))return JSON.stringify({st:'nofront'});const g=panel(p);if(!g)return JSON.stringify({st:'nopanel'});
  SE.keystroke('g',{using:['command down','shift down']});delay(1.2);
  const field=(el,dep)=>{let r=[],k=[];try{r=el.uiElements.role();k=el.uiElements()}catch(e){return null}
    for(let i=0;i<r.length;i++)if(/^AX(TextField|ComboBox)$/.test(S(r[i])))return k[i];
    if(dep>0)for(let i=0;i<r.length;i++)if(/Group|Scroll|Split/.test(S(r[i]))){const f=field(k[i],dep-1);if(f)return f}return null};
  const sheet=()=>{try{const s=g.el.sheets();if(s.length)return s[0]}catch(e){}return null};
  let how='colar',s=sheet(),f=s&&field(s,3);
  if(!front(p))return JSON.stringify({st:'nofront'});
  SE.keystroke('v',{using:['command down']});delay(.7);
  if(f){let v='';try{v=S(f.value())}catch(e){}if(v.replace(/\\/$/,'')!==dir)try{f.value=dir;how='campo';delay(.4)}catch(e){}}
  SE.keyCode(36);delay(1.3);
  if(sheet()){SE.keyCode(36);delay(1)}
  return JSON.stringify({st:'ok',how,folha:!!s,aberta:!!sheet()})`);
const SAVE=wrap(`
  if(!front(p))return JSON.stringify({st:'nofront'});const g=panel(p);if(!g)return JSON.stringify({st:'nopanel'});
  const b=g.b.filter(x=>YES.test(x[0]))[0];try{b[1].click()}catch(e){SE.keyCode(36)}return JSON.stringify({st:'ok',botao:b[0]})`);
module.exports={OPEN,STATE,GOTO,SAVE};
