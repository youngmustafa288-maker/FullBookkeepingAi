import {useMemo,useState} from 'react'
import {Download} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {cashbook,bankCodeFor} from '../bookkeeping/reconciliation.mjs'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {downloadCsv} from '../lib/format'
import {evidenceUrl,hasStoredFile} from '../lib/evidence'

/** Opens the source file (receipt, invoice or statement) in a new tab. */
// The tab opens on the click itself (browsers block tabs opened later), then goes to the file once its link is ready.
const openSource=async(evidence:string)=>{const tab=window.open('','_blank');if(tab)tab.opener=null;const url=await evidenceUrl(evidence).catch(()=>undefined);if(tab){if(url)tab.location.href=url;else tab.close()}}

const money=(c:number)=>c?(Math.abs(c)/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2}):''
const day=(d:string)=>{const [y,m,dd]=d.split('-');return `${dd}/${m}/${y}`}

/** The bank statement as a plain table: every line with debit, credit, running balance and what it matched. */
export function BankStatementTable({currency}:{currency:string}){
 const {state}=useBookkeeping()
 const accounts=[...new Set((state.bankStatements||[]).filter(b=>b.currency===currency).map(b=>b.account))].sort()
 const [pick,setPick]=useState('')
 const account=accounts.includes(pick)?pick:accounts[0]||''
 const chart=useMemo(()=>{try{return parseChart(state.contexts.glCodes)}catch{return new Map()}},[state.contexts.glCodes])
 const code=account?bankCodeFor(state,account):''
 const docs=useMemo(()=>new Map(state.documents.map(d=>[d.id,d])),[state.documents])
 const statements=(state.bankStatements||[]).filter(b=>b.account===account&&b.currency===currency).sort((a,b)=>a.endDate.localeCompare(b.endDate))
 const lines=statements.flatMap(st=>{
  let balance=st.opening
  const rows=state.bankRows.filter(r=>r.statementId===st.id).map(r=>{
   balance+=r.amount
   const m=state.matches.find(x=>x.bankId===r.id),d=m?docs.get(m.documentId):undefined
   return {key:r.id,date:r.date,text:r.reference||'(no description)',out:r.amount<0?-r.amount:0,in:r.amount>0?r.amount:0,balance,status:d?`${d.reference} · ${d.party}`:'',matched:Boolean(d),source:d?.evidence||''}
  })
  return [{key:`${st.id}-open`,date:'',text:'Opening balance',out:0,in:0,balance:st.opening,status:'',matched:true,source:'',bold:true},...rows,{key:`${st.id}-close`,date:st.endDate,text:'Closing balance',out:0,in:0,balance:st.closing,status:'',matched:true,source:'',bold:true}]
 })
 // The uploaded statement files behind this table (the case that imported each one).
 const statementFiles=statements.map(st=>state.cases.find(c=>c.id===st.id.split(':action:')[0])?.evidence||'').filter(hasStoredFile)
 const bookOnly=cashbook(state,'9999-12-31',currency,account).filter(d=>!d.matched)
 const notMatched=lines.filter(l=>!l.matched).length
 const csv=()=>downloadCsv(`bank-${account}-${currency}.csv`,lines.map(l=>({Date:l.date,Description:l.text,Debit:money(l.out),Credit:money(l.in),Balance:(l.balance/100).toFixed(2),'Matched to':l.matched?l.status:'Not matched'})))
 if(!account)return <p className="ui-hint">Upload a bank statement to see it here.</p>
 return <div className="ui-section" style={{marginTop:12}}>
  <div className="ui-row" style={{justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
   <div className="ui-row" style={{gap:8}}>
    {accounts.length>1?<select className="ui-select" value={account} onChange={e=>setPick(e.target.value)} aria-label="Bank account">{accounts.map(a=><option key={a} value={a}>{a} {chart.get(a)?.name||''}</option>)}</select>
     :<strong style={{fontWeight:500}}>{code} {chart.get(code)?.name||account}</strong>}
    {statementFiles.map((f,i)=><button key={f} className="ui-link ui-small" onClick={()=>void openSource(f)}>Statement{statementFiles.length>1?` ${i+1}`:''} (PDF)</button>)}
    <span className="ui-small ui-muted">{lines.length-statements.length*2} lines · {notMatched?`${notMatched} not matched`:'all matched'}</span>
   </div>
   <button className="ui-btn ui-btn--soft ui-btn--sm" onClick={csv}><Download size={14}/> Download CSV</button>
  </div>
  <div className="ui-scroll" style={{marginTop:10}}><table className="ui-table ui-sheet">
   <thead><tr><th>Date</th><th>Description</th><th style={{textAlign:'right'}}>Debit (out)</th><th style={{textAlign:'right'}}>Credit (in)</th><th style={{textAlign:'right'}}>Balance</th><th>Matched to</th></tr></thead>
   <tbody>{lines.map(l=><tr key={l.key} className={'bold' in l?'ui-sheet__total':undefined}>
    <td className="ui-mono">{l.date?day(l.date):''}</td><td>{l.text}</td>
    <td className="ui-mono" style={{textAlign:'right'}}>{money(l.out)}</td><td className="ui-mono" style={{textAlign:'right'}}>{money(l.in)}</td>
    <td className="ui-mono" style={{textAlign:'right'}}>{(l.balance/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
    <td>{'bold' in l?'':l.matched?(hasStoredFile(l.source)?<button className="ui-link ui-small" title="Open the source document" onClick={()=>void openSource(l.source)}>{l.status}</button>:<span className="ui-small">{l.status}</span>):<span className="ui-small" style={{color:'#b3321f'}}>Not matched</span>}</td>
   </tr>)}</tbody>
  </table></div>
  {bookOnly.length>0&&<>
   <h4 style={{margin:'18px 0 8px',fontWeight:500}}>In the books, not on the statement ({bookOnly.length})</h4>
   <div className="ui-scroll"><table className="ui-table ui-sheet">
    <thead><tr><th>Date</th><th>Reference</th><th>Party</th><th style={{textAlign:'right'}}>Debit (out)</th><th style={{textAlign:'right'}}>Credit (in)</th></tr></thead>
    <tbody>{bookOnly.map(d=><tr key={d.id}><td className="ui-mono">{day(d.date)}</td><td>{hasStoredFile(d.evidence)?<button className="ui-link" title="Open the source document" onClick={()=>void openSource(d.evidence)}>{d.reference}</button>:d.reference}</td><td>{d.party}</td><td className="ui-mono" style={{textAlign:'right'}}>{d.signedAmount<0?money(d.signedAmount):''}</td><td className="ui-mono" style={{textAlign:'right'}}>{d.signedAmount>0?money(d.signedAmount):''}</td></tr>)}</tbody>
   </table></div>
  </>}
 </div>
}
