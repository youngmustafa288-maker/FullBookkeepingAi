import {useState} from 'react'
import {Download,Loader2} from 'lucide-react'
import {saveBlob} from '../lib/zip'

const url='/samples/ABC-Company-Oct-2026-sample-pack.zip'

/** Download link for the demo pack. Testers unzip it and drop the files in themselves. */
export function SampleData({where}:{where:'inbox'|'setup'}){
 const [state,setState]=useState<''|'busy'|'done'|'error'>('')
 const get=async(e:React.MouseEvent)=>{
  e.preventDefault();e.stopPropagation();if(state==='busy')return
  setState('busy')
  try{const r=await fetch(url);if(!r.ok)throw Error();saveBlob(await r.blob(),'ABC-Company-Oct-2026-sample-pack.zip');setState('done')}catch{setState('error')}
 }
 return <span className="ui-small ui-muted" style={{display:'inline-flex',flexWrap:'wrap',alignItems:'center',gap:6}}>
  <button type="button" className="ui-link" onClick={get} disabled={state==='busy'} style={{display:'inline-flex',alignItems:'center',gap:4}}>{state==='busy'?<Loader2 size={13} className="ui-spin"/>:<Download size={13}/>}Try with sample data</button>
  <span>{state==='busy'?'Downloading (17 MB)…':state==='done'?'Saved to your Downloads. Unzip it. Drop 1-Client-setup on Client setup, 2-Documents on the Inbox and 3-Bank-statement on Bank recon. 4-Answer-sheet shows the right results.':state==='error'?'Could not download. Try again.':where==='setup'?'Sample company with setup files, documents and a bank statement.':'Sample company: setup files, 30 documents and a bank statement.'}</span>
 </span>
}
