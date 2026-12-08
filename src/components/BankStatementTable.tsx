import {useMemo,useState} from 'react'
import {FileText,Table2} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {cashbook,bankCodeFor} from '../bookkeeping/reconciliation.mjs'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {evidenceUrl,hasStoredFile} from '../lib/evidence'
import {ListViewer} from './ListViewer'

const money=(c:number)=>c?(Math.abs(c)/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2}):''
const day=(d:string)=>{if(!d)return '';const [y,m,dd]=d.split('-');return `${dd}/${m}/${y}`}
// The tab opens on the click itself (browsers block tabs opened later), then goes to the file once its link is ready.
const openSource=async(evidence:string)=>{const tab=window.open('','_blank');if(tab)tab.opener=null;const url=await evidenceUrl(evidence).catch(()=>undefined);if(tab){if(url)tab.location.href=url;else tab.close()}}
type Row=Record<string,string>

/** The bank statement and the book entries missing from it, as list rows that open a table (like Client setup). */
export function BankStatementTable({currency}:{currency:string}){
 const {state}=useBookkeeping()
 const accounts=[...new Set((state.bankStatements||[]).filter(b=>b.currency===currency).map(b=>b.account))].sort()
 const [pick,setPick]=useState(''),[view,setView]=useState<'statement'|'books'|null>(null)
 const account=accounts.includes(pick)?pick:accounts[0]||''
 const chart=useMemo(()=>{try{return parseChart(state.contexts.glCodes)}catch{return new Map()}},[state.contexts.glCodes])
 const code=account?bankCodeFor(state,account):''
 const bankName=`${code||account} ${chart.get(code)?.name||''}`.trim()
 const docs=useMemo(()=>new Map(state.documents.map(d=>[d.id,d])),[state.documents])
 const statements=(state.bankStatements||[]).filter(b=>b.account===account&&b.currency===currency).sort((a,b)=>a.endDate.localeCompare(b.endDate))
 const statementFiles=statements.map(st=>state.cases.find(c=>c.id===st.id.split(':action:')[0])?.evidence||'').filter(hasStoredFile)
 const rows:Row[]=statements.flatMap(st=>{
  let balance=st.opening
  const lines=state.bankRows.filter(r=>r.statementId===st.id).map(r=>{
   balance+=r.amount
   const m=state.matches.find(x=>x.bankId===r.id),d=m?docs.get(m.documentId):undefined
   return {Date:day(r.date),Description:r.reference||'(no description)',Debit:r.amount<0?money(r.amount):'',Credit:r.amount>0?money(r.amount):'',Balance:money(balance)||'0.00','Matched to':d?`${d.reference} · ${d.party}`:'Not matched',_source:d?.evidence||'',_open:d?'':'1'}
  })
  return [{Date:'',Description:'Opening balance',Debit:'',Credit:'',Balance:money(st.opening)||'0.00','Matched to':'',_source:'',_open:''},...lines,{Date:day(st.endDate),Description:'Closing balance',Debit:'',Credit:'',Balance:money(st.closing)||'0.00','Matched to':'',_source:'',_open:''}]
 })
 const books:Row[]=cashbook(state,'9999-12-31',currency,account).filter(d=>!d.matched).map(d=>({Date:day(d.date),Reference:d.reference,Party:d.party,Debit:d.signedAmount<0?money(d.signedAmount):'',Credit:d.signedAmount>0?money(d.signedAmount):'',_source:d.evidence||''}))
 const lineCount=rows.length-statements.length*2,open=rows.filter(r=>r._open).length
 const summary=`${lineCount} lines · ${open?`${open} not matched`:'all matched'}`
 // Links to the source file, and "Not matched" in red.
 const cell=(r:Row,c:string)=>{
  if((c==='Matched to'||c==='Reference')&&hasStoredFile(r._source))return <button className="ui-link" title="Open the source document" onClick={()=>void openSource(r._source)}>{r[c]}</button>
  if(c==='Matched to'&&r._open)return <span style={{color:'#b3321f'}}>Not matched</span>
  return undefined
 }
 if(!account)return null
 return <div className="ui-section ui-filelist" style={{marginTop:12}}>
  {accounts.length>1&&<div className="ui-row" style={{padding:'8px 14px'}}><select className="ui-select" value={account} onChange={e=>setPick(e.target.value)} aria-label="Bank account">{accounts.map(a=><option key={a} value={a}>{a} {chart.get(a)?.name||''}</option>)}</select></div>}
  <div className="ui-rule">
   <span><strong style={{fontWeight:500,display:'block'}}>Bank statement · {bankName}</strong><span className="ui-small ui-muted">{summary}</span></span>
   <span className="ui-row" style={{gap:6}}>
    {statementFiles.map((f,i)=><button key={f} className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>void openSource(f)}><FileText size={14}/>PDF{statementFiles.length>1?` ${i+1}`:''}</button>)}
    <button className="ui-btn ui-btn--soft ui-btn--sm" onClick={()=>setView('statement')}><Table2 size={14}/>View</button>
   </span>
  </div>
  <div className="ui-rule">
   <span><strong style={{fontWeight:500,display:'block'}}>In the books, not on the statement</strong><span className="ui-small ui-muted">{books.length?`${books.length} payment${books.length===1?'':'s'} or receipt${books.length===1?'':'s'}`:'None'}</span></span>
   <button className="ui-btn ui-btn--soft ui-btn--sm" disabled={!books.length} onClick={()=>setView('books')}><Table2 size={14}/>View</button>
  </div>
  {view==='statement'&&<ListViewer title={`Bank statement · ${bankName}`} subtitle={summary} columns={['Date','Description','Debit','Credit','Balance','Matched to']} right={['Debit','Credit','Balance']} rows={rows} cell={cell} fileName={`Bank statement ${code||account}`} onClose={()=>setView(null)}/>}
  {view==='books'&&<ListViewer title="In the books, not on the statement" subtitle={bankName} columns={['Date','Reference','Party','Debit','Credit']} right={['Debit','Credit']} rows={books} cell={cell} fileName={`Not on statement ${code||account}`} onClose={()=>setView(null)}/>}
 </div>
}
