// DAWs simuladas para teste
const fs=require('fs'),path=require('path');
function wav(file,{sec=8,rate=48000,ch=2,bits=24,f=220,amp=.5,float=false,click=0}){
  const n=Math.round(sec*rate),w=bits/8,b=Buffer.alloc(44+n*ch*w);
  b.write('RIFF',0);b.writeUInt32LE(36+n*ch*w,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(float?3:1,20);b.writeUInt16LE(ch,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*ch*w,28);b.writeUInt16LE(ch*w,32);b.writeUInt16LE(bits,34);b.write('data',36);b.writeUInt32LE(n*ch*w,40);
  for(let i=0;i<n;i++){let x=amp*Math.sin(2*Math.PI*f*i/rate)*(.55+.45*Math.sin(i/rate*2.1+f));if(click){const p=i%Math.round(rate*60/click);x=p<rate*.02?amp*Math.sin(2*Math.PI*1500*i/rate)*(1-p/(rate*.02)):0}
    for(let c=0;c<ch;c++){const o=44+(i*ch+c)*w;float?b.writeFloatLE(x,o):b.writeIntLE(Math.round(x*(2**(bits-1)-1)),o,w)}}
  fs.writeFileSync(file,b);
}
module.exports={wav};
if(require.main===module&&process.argv.includes('-renderproject')){ // REAPER -renderproject
  const {parse}=require('../engines/reaper'),t=fs.readFileSync(process.argv.at(-1),'utf8');fs.writeFileSync(process.env.MB_LOG||'/tmp/last.rpp',t);
  const dir=t.match(/RENDER_FILE "(.*)"/)[1],rate=+t.match(/RENDER_FMT 0 2 (\d+)/)[1]||48000,s=parse(t),o=t.split('\n').filter(l=>/^ {4}SEL /.test(l)).map(l=>l.trim()==='SEL 1');
  s.tracks.forEach((k,i)=>{if(o[i])wav(path.join(dir,k.name+'.wav'),{sec:+process.env.MB_SEC||8,rate,f:110*(i+1),amp:i===5?0:.2+.1*(i%6),click:i===0?92:0})});
}
