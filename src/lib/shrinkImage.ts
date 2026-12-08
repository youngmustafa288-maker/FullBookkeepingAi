/** The server takes files up to 3 MB. Phone photos are often bigger, so photos are resized
 *  in the browser first (longest side 2000 px, JPEG). Text stays sharp enough to read. */
const LIMIT=3_000_000,MAX_SIDE=2000
const isPhoto=(f:File)=>/^image\/(jpeg|png|webp|heic|heif)$/i.test(f.type)||/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)

export async function readyForUpload(file:File):Promise<File>{
 if(!isPhoto(file)){
  if(file.size>LIMIT)throw Error(`${file.name} is ${(file.size/1e6).toFixed(1)} MB. The limit is 3 MB. Split it into smaller files.`)
  return file
 }
 const heic=/heic|heif/i.test(file.type+file.name)
 // Small JPG/PNG/WebP photos go as they are.
 if(!heic&&file.size<=1_500_000)return file
 let bitmap:ImageBitmap
 try{bitmap=await createImageBitmap(file)}
 catch{throw Error(`${file.name} can't be opened here. Save it as JPG and upload again.`)}
 const scale=Math.min(1,MAX_SIDE/Math.max(bitmap.width,bitmap.height))
 const canvas=document.createElement('canvas')
 canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale)
 const ctx=canvas.getContext('2d')!
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.()
 for(const quality of [0.85,0.7,0.55]){
  const blob=await new Promise<Blob|null>(r=>canvas.toBlob(r,'image/jpeg',quality))
  if(blob&&blob.size<=LIMIT)return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg',lastModified:file.lastModified})
 }
 throw Error(`${file.name} is still over 3 MB after shrinking. Take the photo again closer to the document.`)
}
