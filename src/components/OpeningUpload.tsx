import {useEffect,useMemo,useState} from 'react'
import {Download} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {minor} from '../bookkeeping/engine.mjs'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {reviewOpeningGrid} from '../bookkeeping/opening.mjs'
import {readOpeningFile} from './OpeningBalances'
import {downloadCsv} from '../lib/format'
import {rm} from '../lib/clientSettings'
import {OpenInvoices} from './OpenInvoices'

const lastDayOfPreviousMonth=()=>{const d=new Date();return new Date(Date.UTC(d.getFullYear(),d.getMonth(),0)).toISOString().slice(0,10)}
/** Finds a date like "31 Oct 2026" or "2026-10-31" in a file name. */
function dateFromName(name:string){
 const iso=name.match(/(20\d\d)[-_.](\d\d)[-_.](\d\d)/);if(iso)return `${iso[1]}-${iso[2]}-${iso[3]}`
 const m=name.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*(20\d\d)/i)
 if(m){const mon=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase())+1;return `${m[3]}-${String(mon).padStart(2,'0')}-${m[1].padStart(2,'0')}`}
 return ''
}

/** Opening balances: drop or browse a trial balance, check it, pick the date, save. */
export function OpeningUpload({file,currency,clientId,onDone}:{file:File|null;currency:string;clientId:string;onDone:(msg:string)=>void}){
 const {state,act,busy}=useBookkeeping()
 const [source,setSource]=useState<{name:string;grid:string[][];sha256:string}|null>(null)
 const [date,setDate]=useState(lastDayOfPreviousMonth()),[error,setError]=useState(''),[reading,setReading]=useState(false)
 const existing=state.journals.find(j=>j.kind==='opening'&&j.currency===currency)
 const chart=useMemo(()=>{try{return parseChart(state.contexts.glCodes)}catch{return new Map()}},[state.contexts.glCodes])
 useEffect(()=>{if(!file)return;setError('');setReading(true);readOpeningFile(file).then(s=>{setSource(s);const d=dateFromName(file.name);if(d)setDate(d)}).catch(e=>setError(e instanceof Error?e.message:'Could not open that file.')).finally(()=>setReading(false))},[file])
 const review=useMemo(()=>{if(!source)return null;try{return {ok:reviewOpeningGrid(source.grid,chart,currency,minor),err:''}}catch(e){return {ok:null,err:e instanceof Error?e.message:'Could not check this file.'}}},[source,chart,currency])
 const save=async()=>{
  if(!review?.ok||!source)return;setError('')
  try{
   await act('journal',{kind:'opening',reference:`OPEN-${currency}-${date}`,date,currency,description:`Opening balances for ${clientId}`,evidence:`Opening trial balance: ${source.name}${source.sha256?`; SHA-256 ${source.sha256}`:''}`,lines:review.ok.lines})
   setSource(null);onDone('Opening balances saved.')
  }catch(e){setError(e instanceof Error?e.message:'Could not save opening balances.')}
 }
 const template=()=>downloadCsv(`opening-balances-template.csv`,[...chart.values()].filter(a=>a.active).map(a=>({Code:a.code,Name:a.name,Debit:'',Credit:''})))

 if(existing)return <><p className="ui-hint">Saved as of {existing.date}: {existing.lines.length} accounts, total {rm(existing.debitTotal,currency)}. To change them, ask your accountant for an adjusting entry.</p><OpenInvoices currency={currency}/></>
 if(!chart.size)return <p className="ui-hint">Upload the chart of accounts first. Opening balances use its codes.</p>
 return <div className="ui-opening">
  {!source&&!reading&&<p className="ui-hint">Drop the trial balance on this row, or use the button. It needs Code, Debit and Credit columns. <button type="button" className="ui-link" onClick={template}><Download size={12}/> Download a template</button> with your codes already filled in.</p>}
  {reading&&<p className="ui-hint">Reading the file…</p>}
  {error&&<div className="ui-alert">{error}</div>}
  {review?.err&&<div className="ui-alert">{review.err}</div>}
  {review?.ok&&source&&<>
   <div className="ui-scroll"><table className="ui-table ui-sheet"><thead><tr><th>Code</th><th>Account</th><th style={{textAlign:'right'}}>Debit</th><th style={{textAlign:'right'}}>Credit</th></tr></thead>
    <tbody>{review.ok.lines.map(l=><tr key={l.code}><td className="ui-mono">{l.code}</td><td>{chart.get(l.code)?.name||''}</td><td className="ui-mono" style={{textAlign:'right'}}>{l.debit||''}</td><td className="ui-mono" style={{textAlign:'right'}}>{l.credit||''}</td></tr>)}
     <tr className="ui-sheet__total"><td/><td>Total</td><td className="ui-mono" style={{textAlign:'right'}}>{rm(review.ok.debitTotal,currency)}</td><td className="ui-mono" style={{textAlign:'right'}}>{rm(review.ok.creditTotal,currency)}</td></tr></tbody></table></div>
   <div className="ui-row">
    <label className="ui-field" style={{maxWidth:200}}>Balances as of<input className="ui-input" type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <button className="ui-btn ui-btn--primary" disabled={busy||!date} onClick={save}>Save {review.ok.count} balances</button>
    <span className="ui-hint">Debits and credits match. Check the date before saving. It can't be changed later.</span>
   </div>
  </>}
 </div>
}
