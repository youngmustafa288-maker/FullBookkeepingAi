import {useEffect,useRef,useState} from 'react'
import {FileText} from 'lucide-react'
import {evidenceUrl,hasStoredFile} from '../lib/evidence'
import {loadPdfJs} from './PdfPages'

/** A small picture of the document itself (first page), so people see what it is without opening it. */
export function DocThumb({evidence,name,size=44}:{evidence:string;name:string;size?:number}){
 const box=useRef<HTMLDivElement>(null)
 const [img,setImg]=useState(''),[failed,setFailed]=useState(false),[seen,setSeen]=useState(false)
 // Only load thumbnails that are on screen.
 useEffect(()=>{
  const el=box.current;if(!el)return
  if(typeof IntersectionObserver==='undefined'){setSeen(true);return}
  const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting)){setSeen(true);o.disconnect()}},{rootMargin:'200px'})
  o.observe(el);return()=>o.disconnect()
 },[])
 useEffect(()=>{
  if(!seen||!hasStoredFile(evidence))return
  let live=true
  ;(async()=>{
   try{
    const url=await evidenceUrl(evidence,600);if(!url||!live)throw Error()
    const ext=(name.split('.').pop()||'').toLowerCase(),path=new URL(url).pathname.toLowerCase()
    const isPdf=ext==='pdf'||path.endsWith('.pdf')
    if(!isPdf){setImg(url);return}
    const pdfjs=await loadPdfJs(),doc=await pdfjs.getDocument({url}).promise,page=await doc.getPage(1)
    const base=page.getViewport({scale:1}),vp=page.getViewport({scale:(size*3)/base.width})
    const canvas=document.createElement('canvas');canvas.width=Math.floor(vp.width);canvas.height=Math.floor(vp.height)
    await page.render({canvasContext:canvas.getContext('2d')!,viewport:vp}).promise
    if(live)setImg(canvas.toDataURL('image/jpeg',.8))
    void doc.destroy?.()
   }catch{if(live)setFailed(true)}
  })()
  return()=>{live=false}
 },[seen,evidence,name,size])
 return <div ref={box} className="ui-thumb" style={{width:size,height:size*1.3}}>
  {img&&!failed?<img src={img} alt="" loading="lazy" onError={()=>setFailed(true)}/>:<FileText size={16}/>}
 </div>
}
