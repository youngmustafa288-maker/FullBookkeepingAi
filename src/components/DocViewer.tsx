import {useEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {ExternalLink,X} from 'lucide-react'
import {evidenceUrl} from '../lib/evidence'
import {originalName} from '../lib/docTypes'
import {PdfPages,usePhoneView} from './PdfPages'

/** Opens a stored source document in a popup, at the given page for PDFs. */
export function DocViewer({evidence,title,page,onClose}:{evidence:string;title:string;page?:number|null;onClose:()=>void}){
 const [url,setUrl]=useState<string|null|undefined>(undefined)
 const phone=usePhoneView()
 useEffect(()=>{let live=true;void evidenceUrl(evidence,300).then(u=>{if(live)setUrl(u||null)});return()=>{live=false}},[evidence])
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[onClose])
 const name=originalName(evidence),isPdf=/\.pdf$/i.test(name),isImage=/\.(jpe?g|png|webp)$/i.test(name)
 const src=url&&isPdf&&page?`${url}#page=${page}`:url||''
 return createPortal(<div className="ui-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div className="ui-card ui-viewer" role="dialog" aria-label={title}>
   <div className="ui-spread"><div><strong>{title}</strong><small className="ui-hint" style={{display:'block'}}>{name}{page?` · page ${page}`:''}</small></div>
    <div className="ui-row">{url&&<a className="ui-btn ui-btn--ghost ui-btn--sm" href={src} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/>Open</a>}<button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Close" onClick={onClose}><X size={16}/></button></div></div>
   <div className="ui-viewer__body">
    {url===undefined?<div className="ui-empty">Loading…</div>
    :url===null?<div className="ui-empty">This file wasn't stored, so it can't be shown. It may be from an older upload.</div>
    :isImage?<img src={url} alt={title}/>
    :isPdf?(phone?<PdfPages url={url} title={title} startPage={page}/>:<iframe src={src} title={title}/>)
    :<div className="ui-empty">Preview not available. Use Open to download it.</div>}
   </div>
  </div>
 </div>,document.body)
}
