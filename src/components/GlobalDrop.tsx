import {useEffect,useRef,useState} from 'react'
import {UploadCloud} from 'lucide-react'
import {useProcessor} from '../context/ProcessorContext'
import type {PageId} from '../types'
import {routeFiles,queueInboxFiles} from '../lib/setupFiles'

/** Drop files anywhere in the app. Bank recon takes statements; every other page sends files to the Inbox. */
export function GlobalDrop({page,setPage}:{page:PageId;setPage:(p:PageId)=>void}){
 const {upload,processing}=useProcessor()
 const [over,setOver]=useState(false),depth=useRef(0)
 const toBank=page==='bank'
 const ref=useRef({page,toBank,processing,upload,setPage});ref.current={page,toBank,processing,upload,setPage}
 useEffect(()=>{
  const hasFiles=(e:DragEvent)=>Array.from(e.dataTransfer?.types||[]).includes('Files')
  const enter=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();depth.current++;setOver(true);document.body.classList.add('is-dragging-files')}
  const overFn=(e:DragEvent)=>{if(!hasFiles(e))return;e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy'}
  const leave=(e:DragEvent)=>{if(!hasFiles(e))return;depth.current=Math.max(0,depth.current-1);if(!depth.current){setOver(false);document.body.classList.remove('is-dragging-files')}}
  const drop=(e:DragEvent)=>{
   depth.current=0;setOver(false);document.body.classList.remove('is-dragging-files')
   if(!hasFiles(e)||e.defaultPrevented)return
   e.preventDefault()
   const files=e.dataTransfer?.files;if(!files?.length)return
   const r=ref.current
   if(r.processing&&r.page!=='setup')return
   if(r.toBank){void r.upload(files,'bank-reconciliation');return}
   routeFiles(files,r.page,p=>r.setPage(p),list=>queueInboxFiles(list))
  }
  window.addEventListener('dragenter',enter);window.addEventListener('dragover',overFn);window.addEventListener('dragleave',leave);window.addEventListener('drop',drop)
  return()=>{window.removeEventListener('dragenter',enter);window.removeEventListener('dragover',overFn);window.removeEventListener('dragleave',leave);window.removeEventListener('drop',drop)}
 },[])
 if(!over||page==='setup')return null
 return <div className="ui-globaldrop" aria-live="polite">
  <div className="ui-globaldrop__box">
   <UploadCloud size={36}/>
   <strong>{processing?'Wait for the current files to finish':toBank?'Drop bank statements':'Drop to upload'}</strong>
   <small>{processing?'AI is still reading the last batch.':toBank?'AI reads every line and matches it.':'AI sorts them in the Inbox. Account lists go to Client setup.'}</small>
  </div>
 </div>
}
