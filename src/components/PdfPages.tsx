import {useEffect,useRef,useState} from 'react'

/** Phones can't show PDFs inside an iframe (they show an "Open" button instead).
 *  This draws each PDF page as a picture so the document shows straight away. */
const PDFJS='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/'
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let lib:Promise<any>|null=null
export function loadPdfJs(){
 if(!lib)lib=import(/* @vite-ignore */ `${PDFJS}pdf.min.mjs`).then(m=>{m.GlobalWorkerOptions.workerSrc=`${PDFJS}pdf.worker.min.mjs`;return m}).catch(e=>{lib=null;throw e})
 return lib
}

export function usePhoneView(){
 const q='(pointer: coarse), (max-width: 860px)'
 const [phone,setPhone]=useState(()=>typeof window!=='undefined'&&window.matchMedia(q).matches)
 useEffect(()=>{const m=window.matchMedia(q);const on=()=>setPhone(m.matches);m.addEventListener('change',on);return()=>m.removeEventListener('change',on)},[])
 return phone
}

export function PdfPages({url,title,startPage,maxPages=30}:{url:string;title:string;startPage?:number|null;maxPages?:number}){
 const box=useRef<HTMLDivElement>(null)
 const [state,setState]=useState<'loading'|'ready'|'failed'>('loading')
 useEffect(()=>{
  let live=true
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let doc:any=null
  const el=box.current
  if(!el)return
  el.innerHTML=''
  setState('loading')
  ;(async()=>{
   try{
    const pdfjs=await loadPdfJs()
    doc=await pdfjs.getDocument({url}).promise
    if(!live)return
    const width=Math.max(240,el.clientWidth||320),ratio=Math.min(window.devicePixelRatio||1,2)
    const count=Math.min(doc.numPages,maxPages)
    let target:HTMLCanvasElement|null=null
    for(let n=1;n<=count&&live;n++){
     const page=await doc.getPage(n)
     const base=page.getViewport({scale:1}),vp=page.getViewport({scale:(width/base.width)*ratio})
     const canvas=document.createElement('canvas')
     canvas.width=Math.floor(vp.width);canvas.height=Math.floor(vp.height)
     canvas.className='ui-pdfpages__page'
     canvas.setAttribute('aria-label',`${title}, page ${n}`)
     el.appendChild(canvas)
     await page.render({canvasContext:canvas.getContext('2d')!,viewport:vp}).promise
     if(n===startPage)target=canvas
     if(n===1&&live)setState('ready')
    }
    if(target&&live)target.scrollIntoView({block:'start'})
    if(live&&doc.numPages>count){const p=document.createElement('p');p.className='ui-small ui-muted';p.textContent=`Showing first ${count} of ${doc.numPages} pages.`;el.appendChild(p)}
   }catch{if(live)setState('failed')}
  })()
  return()=>{live=false;void doc?.destroy?.()}
 },[url,title,startPage,maxPages])
 return <div className="ui-pdfpages">
  {state==='loading'&&<div className="ui-empty">Loading…</div>}
  {state==='failed'&&<div className="ui-empty"><a href={url} target="_blank" rel="noreferrer">Couldn't show this PDF. Tap to open it.</a></div>}
  <div ref={box} className="ui-pdfpages__list"/>
 </div>
}
