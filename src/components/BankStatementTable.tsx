import {useMemo,useState} from 'react'
import {DatePicker} from './Pickers'
import {Maximize2} from 'lucide-react'
import {useBookkeeping} from '../bookkeeping/context'
import {cashbook,bankCodeFor} from '../bookkeeping/reconciliation.mjs'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {hasStoredFile} from '../lib/evidence'
import {ListViewer} from './ListViewer'
import {DocViewer} from './DocViewer'
import {DocThumb} from './DocThumb'
import {MonthChips,inMonth,useSharedMonth} from './MonthChips'
import {monthName} from '../lib/clientSettings'

const money=(c:number)=>c?(Math.abs(c)/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2}):''
const day=(d:string)=>{if(!d)return '';const [y,m,dd]=d.split('-');return `${dd}/${m}/${y}`}
type Row=Record<string,string>

/** The bank statement and the book entries missing from it, as list rows that open a table (like Client setup). */
export function BankStatementTable({currency}:{currency:string}){
 const {state,act,busy}=useBookkeeping()
 const accounts=[...new Set((state.bankStatements||[]).filter(b=>b.currency===currency).map(b=>b.account))].sort()
 const [month,setMonth]=useSharedMonth()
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
   return {Date:day(r.date),Description:r.reference||'(no description)',Debit:r.amount<0?money(r.amount):'',Credit:r.amount>0?money(r.amount):'',Balance:money(balance)||'0.00','Matched to':d?`${d.reference} · ${d.party}`:'Not matched',_source:d?.evidence||'',_open:d?'':'1',_id:r.id,_date:r.date,_bal:String(balance)}
  })
  return [{Date:'',Description:'Opening balance',Debit:'',Credit:'',Balance:money(st.opening)||'0.00','Matched to':'',_source:'',_open:''},...lines,{Date:day(st.endDate),Description:'Closing balance',Debit:'',Credit:'',Balance:money(st.closing)||'0.00','Matched to':'',_source:'',_open:''}]
 })
 const books:Row[]=cashbook(state,'9999-12-31',currency,account).filter(d=>!d.matched&&inMonth(month,d.date)).map(d=>({Date:day(d.date),Reference:d.reference,Party:d.party,Debit:d.signedAmount<0?money(d.signedAmount):'',Credit:d.signedAmount>0?money(d.signedAmount):'',_source:d.evidence||''}))
 // One month picked: only its lines, with the balance before and after them.
 const monthRows=(()=>{
  if(month==='all')return rows
  const lines=rows.filter(r=>r._id&&inMonth(month,r._date))
  if(!lines.length)return []
  const first=lines[0],last=lines[lines.length-1],before=Number(first._bal)-(first.Credit?1:-1)*Math.round(Number((first.Credit||first.Debit).replace(/,/g,''))*100)
  return [{Date:'',Description:'Opening balance',Debit:'',Credit:'',Balance:money(before)||'0.00','Matched to':'',_source:'',_open:''},...lines,{Date:'',Description:'Closing balance',Debit:'',Credit:'',Balance:last.Balance,'Matched to':'',_source:'',_open:''}]
 })()
 const lineCount=month==='all'?rows.length-statements.length*2:Math.max(0,monthRows.length-2),open=monthRows.filter(r=>r._open).length
 const summary=`${lineCount} line${lineCount===1?"":"s"} · ${open?`${open} not matched`:'all matched'}`
 const [doc,setDoc]=useState<{evidence:string;title:string}|null>(null)
 const openDoc=(evidence:string,title:string)=>setDoc({evidence,title})
 // Links to the source file (opens inside the app), and "Not matched" in red.
 const cell=(r:Row,c:string)=>{
  if((c==='Matched to'||c==='Reference')&&hasStoredFile(r._source))return <button className="ui-link" title="Preview the source document" onClick={()=>openDoc(r._source,String(r[c]))}>{r[c]}</button>
  if(c==='Matched to'&&r._open)return <span style={{color:'#b3321f'}}>Not matched</span>
  return undefined
 }
 // Phones get a simple list (description, date, amount, match) instead of a wide table.
 const phoneList=(list:Row[])=><div className="ui-inline-list">{list.map((r,i)=>{
  const edge=r.Description==='Opening balance'||r.Description==='Closing balance'
  const amount=r.Debit?`−${r.Debit}`:r.Credit?`+${r.Credit}`:''
  const match=r['Matched to']!==undefined?cell(r,'Matched to')??r['Matched to']:cell(r,'Reference')??r.Reference
  return <div key={i} className={`ui-inline-list__row${edge?' edge':''}`}>
   <div className="ui-grow"><b>{edge?r.Description:(r.Description||r.Party)}</b><small>{edge?`Balance ${r.Balance}`:[r.Date,r.Party&&r.Description!==r.Party?r.Party:''].filter(Boolean).join(' · ')}</small>{!edge&&match&&<small>{match}</small>}</div>
   {!edge&&<span className="ui-mono">{amount}</span>}
  </div>})}</div>
 const table=(columns:string[],right:string[],list:Row[])=><div className="ui-inline-table"><table className="ui-table">
  <thead><tr>{columns.map(c=><th key={c} className={right.includes(c)?'num':''}>{c}</th>)}</tr></thead>
  <tbody>{list.map((r,i)=><tr key={i} style={r.Description==='Opening balance'||r.Description==='Closing balance'?{color:'var(--muted)'}:undefined}>{columns.map(c=><td key={c} className={right.includes(c)?'num':''}>{cell(r,c)??r[c]}</td>)}</tr>)}</tbody>
 </table></div>
 const both=(columns:string[],right:string[],list:Row[])=><>{table(columns,right,list)}{phoneList(list)}</>
 if(!account)return null
 return <div className="ui-section" style={{marginTop:12}}>
  {doc&&<DocViewer evidence={doc.evidence} title={doc.title} onClose={()=>setDoc(null)}/>}
  <div className="ui-card ui-form">
   <div className="ui-spread">
    <div><h2 className="ui-h2">Bank statement · {bankName}</h2><p className="ui-hint">{summary}</p></div>
    <span className="ui-row" style={{gap:10}}>
     {accounts.length>1&&<select className="ui-select" value={account} onChange={e=>setPick(e.target.value)} aria-label="Bank account">{accounts.map(a=><option key={a} value={a}>{a} {chart.get(a)?.name||''}</option>)}</select>}
     {statementFiles.map((f,i)=><button key={f} className="ui-statement-thumb" title="Preview the statement" onClick={()=>openDoc(f,`Bank statement ${i+1}`)}><DocThumb evidence={f} name="statement.pdf" size={36}/></button>)}
     <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setView('statement')} title="Full screen, with tools for unmatched lines"><Maximize2 size={14}/>Full screen</button>
    </span>
   </div>
   <MonthChips dates={state.bankRows.filter(r=>r.account===account&&r.currency===currency).map(r=>r.date)} month={month} onChange={setMonth}/>
   {monthRows.length?both(['Date','Description','Debit','Credit','Balance','Matched to'],['Debit','Credit','Balance'],monthRows):<div className="ui-empty">No statement lines in {monthName(month)}.</div>}
  </div>
  <div className="ui-card ui-form">
   <div><h2 className="ui-h2">In the books, not on the statement</h2><p className="ui-hint">{books.length?`${books.length} payment${books.length===1?'':'s'} or receipt${books.length===1?'':'s'}`:'None. Everything in the books is on the statement.'}</p></div>
   {books.length>0&&both(['Date','Reference','Party','Debit','Credit'],['Debit','Credit'],books)}
  </div>
  {view==='statement'&&<ListViewer title={`Bank statement · ${bankName}`} subtitle={summary} columns={['Date','Description','Debit','Credit','Balance','Matched to']} right={['Debit','Credit','Balance']} rows={monthRows} cell={cell} fileName={`Bank statement ${code||account}`} onClose={()=>setView(null)} footer={<StatementRowTools statements={statements} openLines={state.bankRows.filter(r=>rows.some(x=>x._id===r.id&&x._open))} bankCode={code} chart={[...chart.values()].filter(a=>a.active&&a.code!==code)} currency={currency} act={act} busy={busy}/>}/>}
  {view==='books'&&<ListViewer title="In the books, not on the statement" subtitle={bankName} columns={['Date','Reference','Party','Debit','Credit']} right={['Debit','Credit']} rows={books} cell={cell} fileName={`Not on statement ${code||account}`} onClose={()=>setView(null)}/>}
 </div>
}

type Statement={id:string;closing:number;endDate:string}
type Line={id:string;date:string;amount:number;reference:string;account:string}
type Account={code:string;name:string;type:string}
const toMinor=(v:string)=>{const n=Number(v.replace(/,/g,''));return Number.isFinite(n)&&n>0?Math.round(n*100):0}

/** Under the statement table: add a line the upload missed, or record the entry for a line with no document. */
function StatementRowTools({statements,openLines,bankCode,chart,currency,act,busy}:{statements:Statement[];openLines:Line[];bankCode:string;chart:Account[];currency:string;act:(type:string,payload:Record<string,unknown>,id?:string)=>Promise<unknown>;busy:boolean}){
 const [mode,setMode]=useState<'line'|'entry'|null>(null),[msg,setMsg]=useState(''),[err,setErr]=useState('')
 const last=statements[statements.length-1]
 const [line,setLine]=useState({date:last?.endDate||'',text:'',dir:'out',amount:'',reason:''})
 const [entry,setEntry]=useState({lineId:'',code:'',party:''})
 const amt=toMinor(line.amount),signed=line.dir==='out'?-amt:amt
 const run=async(f:()=>Promise<void>,ok:string)=>{setErr('');setMsg('');try{await f();setMsg(ok);setMode(null)}catch(e){setErr(e instanceof Error?e.message:'That did not work.')}}
 const addLine=()=>run(async()=>{
  if(!last)throw Error('Upload a statement first.')
  await act('bank-add-row',{statementId:last.id,date:line.date,reference:line.text.trim(),amount:signed,reason:line.reason.trim()||'Missed by the upload',closing:last.closing+signed})
  setLine({date:last.endDate,text:'',dir:'out',amount:'',reason:''})
 },'Line added. Check the new closing balance against the bank.')
 const chosen=openLines.find(l=>l.id===entry.lineId)
 const record=()=>run(async()=>{
  if(!chosen)throw Error('Pick the bank line.')
  if(!entry.code)throw Error('Pick the account.')
  if(!bankCode)throw Error('This bank account is not linked to a GL code yet.')
  const caseId=crypto.randomUUID(),value=(Math.abs(chosen.amount)/100).toFixed(2),out=chosen.amount<0
  const reference=`${chosen.reference||'Bank line'} ${chosen.date}`.slice(0,200),evidence=`Bank statement line: ${chosen.reference||'(no description)'} on ${chosen.date}`
  const party=entry.party.trim()||'Bank'
  await act('stage-case',{workflow:'purchase-expenses',message:'Recorded from the bank statement by a person.',evidence,filename:'Bank statement line',fields:{},warnings:[],missing:[],blocked:false,confidence:null,actions:[
   {type:'document',payload:{kind:'miscellaneous',direction:out?'out':'in',reference,party,date:chosen.date,amount:value,currency,bankAccount:chosen.account,category:entry.code,evidence}},
   {type:'journal',payload:{kind:'document',reference,sourceDocumentId:'@0',date:chosen.date,currency,evidence,description:chosen.reference,lines:out?[{code:entry.code,debit:value},{code:bankCode,credit:value}]:[{code:bankCode,debit:value},{code:entry.code,credit:value}]}}]},caseId)
  await act('approve-case',{caseId,reviewed:true,override:true})
  await act('bank-match',{bankId:chosen.id,documentId:`${caseId}:action:0`,date:chosen.date,reviewNote:'Recorded from the statement line by a person.'})
  setEntry({lineId:'',code:'',party:''})
 },'Entry recorded and matched.')
 return <div style={{display:'grid',gap:10,width:'100%'}}>
  <div className="ui-row" style={{gap:8,flexWrap:'wrap'}}>
   <button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>setMode(m=>m==='line'?null:'line')}>Add missing bank line</button>
   <button className="ui-btn ui-btn--white ui-btn--sm" disabled={!openLines.length} onClick={()=>setMode(m=>m==='entry'?null:'entry')}>Record entry for a line{openLines.length?` (${openLines.length})`:''}</button>
   {msg&&<span className="ui-hint">{msg}</span>}
  </div>
  {mode==='line'&&<div className="ui-row" style={{gap:8,flexWrap:'wrap',alignItems:'end'}}>
   <div className="ui-field" style={{width:170}}>Date<DatePicker value={line.date} onChange={d=>setLine({...line,date:d})}/></div>
   <label className="ui-field" style={{minWidth:200,flex:1}}>Description<input className="ui-input" value={line.text} placeholder="As on the bank statement" onChange={e=>setLine({...line,text:e.target.value})}/></label>
   <label className="ui-field" style={{width:130}}>Type<select className="ui-select" value={line.dir} onChange={e=>setLine({...line,dir:e.target.value})}><option value="out">Debit (out)</option><option value="in">Credit (in)</option></select></label>
   <label className="ui-field" style={{width:120}}>Amount<input className="ui-input" inputMode="decimal" value={line.amount} placeholder="0.00" onChange={e=>setLine({...line,amount:e.target.value})}/></label>
   <label className="ui-field" style={{minWidth:160,flex:1}}>Why<input className="ui-input" value={line.reason} placeholder="Missed by the upload" onChange={e=>setLine({...line,reason:e.target.value})}/></label>
   <button className="ui-btn ui-btn--primary ui-btn--sm" disabled={busy||!line.date||!line.text.trim()||!amt} onClick={()=>void addLine()}>Add line</button>
   {last&&amt>0&&<span className="ui-hint" style={{width:'100%'}}>Closing balance becomes {currency} {((last.closing+signed)/100).toLocaleString('en-MY',{minimumFractionDigits:2})}. It should match the bank.</span>}
  </div>}
  {mode==='entry'&&<div className="ui-row" style={{gap:8,flexWrap:'wrap',alignItems:'end'}}>
   <label className="ui-field" style={{minWidth:240,flex:1}}>Bank line<select className="ui-select" value={entry.lineId} onChange={e=>setEntry({...entry,lineId:e.target.value})}><option value="">Choose a line that isn't matched</option>{openLines.map(l=><option key={l.id} value={l.id}>{day(l.date)} · {l.reference||'(no description)'} · {l.amount<0?'-':'+'}{money(l.amount)}</option>)}</select></label>
   <label className="ui-field" style={{minWidth:220,flex:1}}>Account<select className="ui-select" value={entry.code} onChange={e=>setEntry({...entry,code:e.target.value})}><option value="">Choose the account</option>{chart.map(a=><option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select></label>
   <label className="ui-field" style={{width:180}}>Paid to / from<input className="ui-input" value={entry.party} placeholder="Bank" onChange={e=>setEntry({...entry,party:e.target.value})}/></label>
   <button className="ui-btn ui-btn--primary ui-btn--sm" disabled={busy||!entry.lineId||!entry.code} onClick={()=>void record()}>Record and match</button>
   {chosen&&entry.code&&<span className="ui-hint" style={{width:'100%'}}>{chosen.amount<0?`Dr ${entry.code} · Cr ${bankCode}`:`Dr ${bankCode} · Cr ${entry.code}`} · {currency} {money(chosen.amount)}</span>}
  </div>}
  {err&&<div className="ui-card-error" role="alert">{err}</div>}
 </div>
}
