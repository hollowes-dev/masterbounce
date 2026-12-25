// Abertura: logo surge, o nome e digitado como em maquina de escrever e a tela some. Clique ou tecla pula.
(()=>{
  const sp=document.getElementById('splash'),el=document.getElementById('spt'),a='MASTER ',full=a+'BOUNCE';let i=0,gone=false;
  const out=()=>{if(gone)return;gone=true;sp.classList.add('out');removeEventListener('keydown',out);setTimeout(()=>sp.remove(),700)};
  const type=()=>{if(gone)return;
    if(i<=full.length){const t=full.slice(0,i++);el.textContent=t.slice(0,a.length);if(t.length>a.length){const b=document.createElement('b');b.textContent=t.slice(a.length);el.append(b)}setTimeout(type,i===1?0:95+Math.random()*60)}
    else{document.getElementById('sps').classList.add('on');setTimeout(out,1100)}};
  setTimeout(type,2300);sp.addEventListener('click',out);addEventListener('keydown',out);
})();
