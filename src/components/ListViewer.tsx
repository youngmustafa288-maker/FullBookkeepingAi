import {useMemo,useRef,useState,type ReactNode} from 'react'
import {Download,FilePlus2,Plus,Search,Trash2,X} from 'lucide-react'
import {toBlob} from '../lib/exporters'
import {saveBlob} from '../lib/zip'
import {guessColumns,readGrid,rowsFrom,glType} from '../lib/listImport'

type Row=Record<string,string>
/**
 * Spreadsheet-style view of a client list, with Excel download.
 * With onSave it becomes editable: change cells, add or remove rows, or add rows from another file.
 */
export function ListViewer({title,columns,rows,fileName,onClose,onSave,choices,right=[],cell,subtitle,footer}:{title:string;columns:string[];rows:Row[];fileName:string;onClose:()=>void;onSave?:(rows:Row[])=>Promise<boolean>;choices?:Record<string,string[]>;
 /** Columns to right-align (amounts). */right?:string[];
 /** Read-only views: draw a cell yourself (e.g. a link); return undefined for the plain text. */cell?:(row:Row,column:string)=>ReactNode|undefined;subtitle?:string;
 /** Read-only views: extra controls under the table. */footer?:ReactNode}){
 const [list,setList]=useState<Row[]>(()=>rows.map(r=>({...r})))
 // Read-only lists follow their rows (e.g. a line just added); editable ones keep the person's edits.
 const shownRows=onSave?list:rows
 const [q,setQ]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(''),[dirty,setDirty]=useState(false)
 const fileRef=useRef<HTMLInputElement>(null),bodyRef=useRef<HTMLDivElement>(null)
 const editable=Boolean(onSave)
 const shown=useMemo(()=>{const t=q.trim().toLowerCase();return shownRows.map((r,i)=>({r,i})).filter(({r})=>!t||columns.some(c=>String(r[c]||'').toLowerCase().includes(t)))},[q,shownRows,columns])
 const change=(i:number,c:string,v:string)=>{setList(l=>l.map((r,j)=>j===i?{...r,[c]:v}:r));setDirty(true)}
 const remove=(i:number)=>{setList(l=>l.filter((_,j)=>j!==i));setDirty(true)}
 const addRow=()=>{setQ('');setList(l=>[...l,Object.fromEntries(columns.map(c=>[c,'']))]);setDirty(true);setTimeout(()=>{bodyRef.current?.scrollTo({top:1e6,behavior:'smooth'});(bodyRef.current?.querySelector('tbody tr:last-child input') as HTMLInputElement|null)?.focus()},50)}
 const addFile=async(file?:File)=>{
  if(!file)return;setNote('')
  try{
   const grid=await readGrid(file),found=rowsFrom(grid,guessColumns(grid))
   if(!found.length){setNote(`No rows with a code and a name in ${file.name}.`);return}
   const incoming:Row[]=found.map(r=>({Code:r.code,Name:r.name,Description:r.name,Type:glType(r.type,r.name),Rate:r.rate}))
   let added=0,updated=0;const next=[...list]
   for(const n of incoming){const k=next.findIndex(x=>(x.Code||'').trim().toLowerCase()===n.Code.trim().toLowerCase());const row=Object.fromEntries(columns.map(c=>[c,n[c]??'']));if(k>=0){next[k]={...next[k],...row};updated++}else{next.push(row);added++}}
   setList(next);setDirty(true);setNote(`From ${file.name}: ${added} added, ${updated} updated. Press Save changes to keep them.`)
  }catch(e){setNote(e instanceof Error?e.message:'Could not read that file.')}
 }
 const save=async()=>{
  const clean=list.map(r=>Object.fromEntries(columns.map(c=>[c,String(r[c]||'').trim()]))).filter(r=>r.Code||r.Name||r.Description)
  const missing=clean.find(r=>!r.Code||!(r.Name||r.Description))
  if(missing){setNote('Every row needs a code and a name. Fill them in or remove the row.');return}
  const codes=clean.map(r=>r.Code.toLowerCase()),dup=codes.find((c,i)=>codes.indexOf(c)!==i)
  if(dup){setNote(`Code ${dup.toUpperCase()} is used twice.`);return}
  setBusy(true);setNote('')
  try{if(onSave&&await onSave(clean)){setList(clean);setDirty(false);setNote('Saved.');return true}}finally{setBusy(false)}
  return false
 }
 const download=async()=>{setBusy(true);const plain=shownRows.map(r=>Object.fromEntries(columns.map(c=>[c,r[c]??''])));try{saveBlob(await toBlob({name:fileName,format:'xlsx',columns,rows:plain,documentIds:[],journalIds:[]}),`${fileName}.xlsx`)}catch{saveBlob(await toBlob({name:fileName,format:'csv',columns,rows:plain,documentIds:[],journalIds:[]}),`${fileName}.csv`)}finally{setBusy(false)}}
 const [asking,setAsking]=useState(false)
 const close=()=>{if(dirty){setAsking(true);return}onClose()}

 return <div className="ui-overlay" onClick={e=>{if(e.target===e.currentTarget)close()}}>
  <div className="ui-card ui-viewer ui-listview" role="dialog" aria-label={title}>
   <div className="ui-spread">
    <div><strong>{title}</strong><small className="ui-hint" style={{display:'block'}}>{subtitle||`${shownRows.length} row${shownRows.length===1?'':'s'}`}{dirty?' · not saved':''}</small></div>
    <div className="ui-row">
     <label className="ui-search"><Search size={16}/><input className="ui-input" placeholder="Search" value={q} onChange={e=>setQ(e.target.value)}/></label>
     <button className="ui-btn ui-btn--ghost ui-btn--sm" disabled={busy||!shownRows.length} onClick={download}><Download size={14}/>Excel</button>
     <button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Close" onClick={close}><X size={16}/></button>
    </div>
   </div>
   {asking&&<div className="ui-confirm" role="alertdialog" aria-label="Unsaved changes">
    <span>You have changes that aren't saved.</span>
    <div className="ui-row">
     <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setAsking(false)}>Keep editing</button>
     <button className="ui-btn ui-btn--white ui-btn--sm" onClick={onClose}>Discard</button>
     <button className="ui-btn ui-btn--primary ui-btn--sm" disabled={busy} onClick={async()=>{if(await save())onClose();else setAsking(false)}}>Save and close</button>
    </div>
   </div>}
   <div className="ui-viewer__body ui-listview__body" ref={bodyRef}>
    <table className={`ui-table ui-sheet${editable?' ui-sheet--edit':''}`}><thead><tr><th>#</th>{columns.map(c=><th key={c} style={right.includes(c)?{textAlign:'right'}:undefined}>{c}</th>)}{editable&&<th/>}</tr></thead>
     <tbody>{shown.slice(0,2000).map(({r,i})=><tr key={i}><td>{i+1}</td>{columns.map(c=><td key={c} className={c==='Code'||right.includes(c)?'ui-mono':''} style={right.includes(c)?{textAlign:'right'}:undefined}>
      {!editable?(cell?.(r,c)??r[c]):choices?.[c]?<select value={r[c]||''} onChange={e=>change(i,c,e.target.value)}>{!choices[c].includes(r[c])&&<option value={r[c]}>{r[c]||'Choose'}</option>}{choices[c].map(o=><option key={o}>{o}</option>)}</select>
      :<input value={r[c]||''} onChange={e=>change(i,c,e.target.value)} placeholder={c==='Code'?'Code':c} aria-label={`${c} row ${i+1}`}/>}
     </td>)}{editable&&<td className="ui-sheet__del"><button aria-label={`Remove row ${i+1}`} onClick={()=>remove(i)}><Trash2 size={14}/></button></td>}</tr>)}</tbody></table>
    {!shown.length&&<div className="ui-empty">{q?'Nothing matches.':'No rows yet. Add one below.'}</div>}
   </div>
   {!editable&&footer&&<div className="ui-listview__foot">{footer}</div>}
   {editable&&<div className="ui-spread ui-listview__foot">
    <div className="ui-row">
     <button className="ui-btn ui-btn--white ui-btn--sm" onClick={addRow}><Plus size={14}/>Add row</button>
     <button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>fileRef.current?.click()}><FilePlus2 size={14}/>Add from file</button>
     <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.txt" onChange={e=>{void addFile(e.target.files?.[0]);e.target.value=''}}/>
     {note&&<span className="ui-hint">{note}</span>}
    </div>
    <button className="ui-btn ui-btn--primary" disabled={busy||!dirty} onClick={save}>{busy?'Saving…':'Save changes'}</button>
   </div>}
  </div>
 </div>
}
