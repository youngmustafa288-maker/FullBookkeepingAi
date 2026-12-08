import {useState} from 'react'
import {Download} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {minor} from '../bookkeeping/engine.mjs'
import {readGrid} from '../lib/listImport'
import {downloadCsv} from '../lib/format'
import {rm} from '../lib/clientSettings'
import {readOpenInvoices,type Row} from '../lib/openInvoices'

/** Unpaid invoices at the opening date, so later payments for them can be matched. */
export function OpenInvoices({currency}:{currency:string}){
 const {state,act,busy}=useBookkeeping()
 const [rows,setRows]=useState<Row[]|null>(null),[file,setFile]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState('')
 const opening=state.journals.find(j=>j.kind==='opening'&&j.currency===currency)
 const already=state.documents.filter(d=>d.opening&&d.currency===currency)
 const control=(code?:string)=>{const l=opening?.lines.find(x=>x.code===code);return l?Math.abs(l.debit-l.credit):null}
 const total=(k:Row['kind'])=>(rows||[]).filter(r=>r.kind===k).reduce((n,r)=>n+minor(r.amount),0)
 const checks=rows?[['Sales (customers owe)','sales-invoice',control(state.controlAccounts?.customer)],['Purchases (we owe)','purchase-invoice',control(state.controlAccounts?.supplier)]] as const:[]
 const load=async(f?:File)=>{
  if(!f)return;setError('');setSaved('')
  try{const {rows,problems}=readOpenInvoices(await readGrid(f));if(problems.length)throw Error(problems.slice(0,5).join(' '));if(!rows.length)throw Error('No invoices found in that file.');setRows(rows);setFile(f.name)}
  catch(e){setRows(null);setError(e instanceof Error?e.message:'Could not read that file.')}
 }
 const save=async()=>{
  if(!rows)return;setError('')
  try{await act('opening-invoices',{currency,evidence:`Unpaid invoices at opening: ${file}`,rows});setSaved(`Saved ${rows.length} unpaid invoices. Payments for them can now be matched.`);setRows(null)}
  catch(e){setError(e instanceof Error?e.message:'Could not save.')}
 }
 const template=()=>downloadCsv('unpaid-invoices-template.csv',[{Type:'Sales',Number:'INV-1088',Party:'Customer name',Date:'2026-11-12',DueDate:'2026-12-12',Amount:'8400.00'},{Type:'Purchase',Number:'BILL-552',Party:'Supplier name',Date:'2026-11-20',DueDate:'2026-12-20',Amount:'1250.00'}])
 if(!opening)return null
 return <div className="ui-opening" style={{marginTop:14}}>
  <strong style={{fontWeight:500}}>Unpaid invoices at {opening.date}</strong>
  {already.length>0&&!rows&&<p className="ui-hint">{already.length} unpaid invoices saved. Add more with another file.</p>}
  {!rows&&<p className="ui-hint">Upload the list of invoices still unpaid on the opening date, so later payments can be matched to them. They won't be exported again. <button type="button" className="ui-link" onClick={template}><Download size={12}/> Download a template</button></p>}
  {!rows&&<label className="ui-btn ui-btn--soft ui-btn--sm" style={{alignSelf:'flex-start'}}>Upload unpaid invoices<input type="file" hidden accept=".csv,.xlsx" onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/></label>}
  {error&&<div className="ui-alert">{error}</div>}
  {saved&&<p className="ui-hint">{saved}</p>}
  {rows&&<>
   <div className="ui-scroll"><table className="ui-table ui-sheet"><thead><tr><th>Type</th><th>Number</th><th>Customer / supplier</th><th>Date</th><th style={{textAlign:'right'}}>Amount</th></tr></thead>
    <tbody>{rows.map((r,i)=><tr key={i}><td>{r.kind==='sales-invoice'?'Sales':'Purchase'}</td><td className="ui-mono">{r.reference}</td><td>{r.party}</td><td className="ui-mono">{r.date}</td><td className="ui-mono" style={{textAlign:'right'}}>{r.amount}</td></tr>)}</tbody></table></div>
   {checks.map(([label,kind,want])=>{const got=total(kind);if(!got&&!want)return null;const ok=want===null||want===got
    return <p key={kind} className="ui-hint" style={ok?undefined:{color:'#b3321f'}}>{label}: {rm(got,currency)}{want!==null&&(ok?' · matches the opening balance':` · opening balance says ${rm(want,currency)}`)}</p>})}
   <div className="ui-row">
    <button className="ui-btn ui-btn--primary" disabled={busy} onClick={()=>void save()}>Save {rows.length} unpaid invoices</button>
    <button className="ui-btn ui-btn--ghost" onClick={()=>setRows(null)}>Cancel</button>
   </div>
  </>}
 </div>
}
