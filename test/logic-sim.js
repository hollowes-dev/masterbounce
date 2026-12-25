#!/usr/bin/env node
// osascript simulado: executa o JavaScript de verdade contra um Logic de mentira, com estado em arquivo
const fs=require('fs'),F='/tmp/fx/sim.json',st=JSON.parse(fs.readFileSync(F,'utf8')),save=()=>fs.writeFileSync(F,JSON.stringify(st));
const [,,,,,code,...args]=process.argv; // -l JavaScript -e codigo args
const coll=l=>{const f=()=>l;l.forEach((x,i)=>f[i]=x);for(const k of ['role','description','title','value','help','name'])f[k]=()=>l.map(x=>x[k]());return f};
const el=(role,o={},kids=[])=>{const e={role:()=>role,description:()=>o.d||'',title:()=>o.t||'',name:()=>o.n||'',help:()=>'',value:()=>o.v??null,enabled:()=>o.en!==false,subrole:()=>o.sr||'',click:()=>{o.click&&o.click()},uiElements:coll(kids),sheets:coll(kids.filter(k=>k.role()==='AXSheet')),menus:coll(kids.filter(k=>k.role()==='AXMenu')),menuItems:coll(kids),attributes:{byName:()=>({value:()=>o.doc||null})}};
  Object.defineProperty(e,'value',{get:()=>()=>o.get?o.get():o.v??null,set:v=>{o.set&&o.set(v)}});return e};
const L=s=>(st.log.push(s),save());
const doExport=()=>{const {wav}=require('./fake');if(!st.dir)return;const seen={};st.names.concat(st.extra?['Extra']:[]).filter(n=>!/vazio/.test(n)).map(n=>{const c=seen[n]=(seen[n]||0)+1;return'Minha Música - '+n+(c>1?' '+(c-1):'')}).forEach((n,i)=>wav(`${st.dir}/${n}.wav`,{sec:2,bits:16,rate:44100,amp:.2,f:100+i*50}))};
const wins=()=>{const w=[el('AXWindow',{n:'Minha Música - Tracks',doc:'file:///tmp/fx/Minha%20M%C3%BAsica.logicx/',sr:'AXStandardWindow'},[el('AXGroup',{},[el('AXLayoutArea',{},st.names.map((n,i)=>el('AXLayoutItem',{d:`Track ${i+1} “${n}”`})))])])];
  if(st.panel){const k=[el('AXSplitGroup',{},[el('AXButton',{n:'Cancel'}),el('AXButton',{n:st.btn||'Save',click(){L('salvou em '+st.dir);if(st.teimoso){st.teimoso--;return save()}st.panel=false;save();doExport()}})])];
    const pw=el('AXWindow',{n:'Save All Tracks',sr:'AXDialog'},k);pw.sheets=()=>st.goto?[el('AXSheet',{},[el('AXTextField',{get:()=>st.field,set:v=>{st.field=v;save()}})])]:[];w.unshift(pw)}
  return w};
const open=()=>{if(!st.quebrado)st.panel=true;L('abriu');if(st.trava){const t=Date.now();while(Date.now()-t<st.trava);}};
const proc={windows:()=>wins(),get frontmost(){return()=>st.front},set frontmost(v){st.front=v;save()},
  menuBars:[{menuBarItems:coll(['Apple','Logic Pro X','File','Edit'].map(n=>el('AXMenuBarItem',{n},[el('AXMenu',{},n==='File'?[el('AXMenuItem',{n:'Save'}),el('AXMenuItem',{n:'Export'},[el('AXMenu',{},[el('AXMenuItem',{n:'Region as Audio File…'}),el('AXMenuItem',{n:'2 Tracks as Audio Files…',click(){L('ERRADO')}}),el('AXMenuItem',{n:st.item||'All Tracks as Audio Files…',en:!st.disabled,click:open})])])]:[])]))) }]};
const SE={processes:{whose:()=>()=>st.fechado?[]:[proc]},
  keystroke(k,o){if(!st.front){L('TECLA FORA DO LOGIC');return}if(k==='g'){st.goto=true;st.field='';save()}else if(k==='v'&&st.goto){st.field=st.semColar?'':st.clip;save()}else if(k==='e')open()},
  keyCode(c){if(c!==36)return;if(st.goto){st.goto=false;st.dir=st.field;L('foi para '+st.dir)}}};
global.Application=n=>n==='System Events'?SE:{activate(){st.front=true;save()},quit(){}};global.delay=()=>{};
if(st.negado){console.error('execution error: osascript is not allowed assistive access. (-1719)');process.exit(1)}
console.log(new Function(code+';return run('+JSON.stringify(args)+')')());
