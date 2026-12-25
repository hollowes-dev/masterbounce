// ZIP sem compressao (audio nao comprime), gravado direto no disco.
const fs=require('fs'),zlib=require('zlib');
function write(dest,items){ // items: [{name, file}|{name, data}]
  const total=items.reduce((s,i)=>s+(i.data?i.data.length:fs.statSync(i.file).size)+200,0);
  if(total>0xFFFFFFF0)throw new Error('O pacote passa de 4 GB.');
  const fd=fs.openSync(dest,'w'),cen=[],d=new Date(),tm=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),dt=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();let p=0;
  try{
    for(const it of items){
      const nm=Buffer.from(it.name,'utf8'),h=Buffer.alloc(30),at=p;let crc=0,n=0;
      p+=30+nm.length;
      const put=b=>{crc=zlib.crc32(b,crc);fs.writeSync(fd,b,0,b.length,p);p+=b.length;n+=b.length};
      if(it.data)put(it.data);else{const s=fs.openSync(it.file,'r'),b=Buffer.alloc(1<<20);let r;while((r=fs.readSync(s,b,0,b.length,null))>0)put(b.subarray(0,r));fs.closeSync(s)}
      h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(tm,10);h.writeUInt16LE(dt,12);h.writeUInt32LE(crc>>>0,14);h.writeUInt32LE(n,18);h.writeUInt32LE(n,22);h.writeUInt16LE(nm.length,26);
      fs.writeSync(fd,h,0,30,at);fs.writeSync(fd,nm,0,nm.length,at+30);
      const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);h.copy(c,6,4,30);c.writeUInt32LE(at,42);cen.push(c,nm);
    }
    const c=Buffer.concat(cen),e=Buffer.alloc(22);fs.writeSync(fd,c,0,c.length,p);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(items.length,8);e.writeUInt16LE(items.length,10);e.writeUInt32LE(c.length,12);e.writeUInt32LE(p,16);fs.writeSync(fd,e,0,22,p+c.length);
  }finally{fs.closeSync(fd)}
}
module.exports={write};
