import {useMemo,useState} from 'react'
import {Download,Search,X} from 'lucide-react'
import {toBlob} from '../lib/exporters'
import {saveBlob} from '../lib/zip'

/** Spreadsheet-style view of a client list (chart of accounts, suppliers, customers, tax codes), with Excel download. */
export function ListViewer({title,columns,rows,fileName,onClose}:{title:string;columns:string[];rows:Record<string,string>[];fileName:string;onClose:()=>void}){
 const [q,setQ]=useState(''),[busy,setBusy]=useState(false)
 const shown=useMemo(()=>{const t=q.trim().toLowerCase();return t?rows.filter(r=>columns.some(c=>String(r[c]||'').toLowerCase().includes(t))):rows},[q,rows,columns])
 const download=async()=>{setBusy(true);try{saveBlob(await toBlob({name:fileName,format:'xlsx',columns,rows,documentIds:[],journalIds:[]}),`${fileName}.xlsx`)}catch{saveBlob(await toBlob({name:fileName,format:'csv',columns,rows,documentIds:[],journalIds:[]}),`${fileName}.csv`)}finally{setBusy(false)}}
 return <div className="ui-overlay" onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div className="ui-card ui-viewer ui-listview" role="dialog" aria-label={title}>
   <div className="ui-spread">
    <div><strong>{title}</strong><small className="ui-hint" style={{display:'block'}}>{rows.length} row{rows.length===1?'':'s'}</small></div>
    <div className="ui-row">
     <label className="ui-search"><Search size={16}/><input className="ui-input" placeholder="Search" value={q} onChange={e=>setQ(e.target.value)}/></label>
     <button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||!rows.length} onClick={download}><Download size={14}/>Excel</button>
     <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Close" onClick={onClose}><X size={16}/></button>
    </div>
   </div>
   <div className="ui-viewer__body ui-listview__body">
    <table className="ui-table ui-sheet"><thead><tr><th>#</th>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
     <tbody>{shown.slice(0,1000).map((r,i)=><tr key={i}><td>{i+1}</td>{columns.map(c=><td key={c} className={c==='Code'?'ui-mono':''}>{r[c]}</td>)}</tr>)}</tbody></table>
    {!shown.length&&<div className="ui-empty">Nothing matches.</div>}
   </div>
  </div>
 </div>
}
