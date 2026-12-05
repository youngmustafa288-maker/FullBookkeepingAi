/** Tiny ZIP writer (no compression). Enough to bundle a month of source files. */
const table=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})()
const crc32=(b:Uint8Array)=>{let c=0xffffffff;for(let i=0;i<b.length;i++)c=table[(c^b[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0}

export function makeZip(files:{name:string;data:Uint8Array}[]):Blob{
 const enc=new TextEncoder(),parts:BlobPart[]=[],central:Uint8Array[]=[]
 let offset=0
 for(const f of files){
  const name=enc.encode(f.name),crc=crc32(f.data),size=f.data.length
  const local=new DataView(new ArrayBuffer(30))
  local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(6,0x0800,true)
  local.setUint32(14,crc,true);local.setUint32(18,size,true);local.setUint32(22,size,true);local.setUint16(26,name.length,true)
  parts.push(local.buffer,name as BlobPart,f.data as BlobPart)
  const c=new DataView(new ArrayBuffer(46))
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true)
  c.setUint32(16,crc,true);c.setUint32(20,size,true);c.setUint32(24,size,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true)
  central.push(new Uint8Array(c.buffer),name)
  offset+=30+name.length+size
 }
 const centralSize=central.reduce((n,b)=>n+b.length,0)
 const end=new DataView(new ArrayBuffer(22))
 end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true)
 end.setUint32(12,centralSize,true);end.setUint32(16,offset,true)
 return new Blob([...parts,...(central as BlobPart[]),end.buffer],{type:'application/zip'})
}

export function saveBlob(blob:Blob,name:string){
 const url=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),2000)
}
