import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowRight,ArrowUp,Camera,ExternalLink,Loader2,Maximize2,Upload,X} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {useProcessor,acceptedFiles} from '../context/ProcessorContext'
import {ReviewDrawer} from '../components/ReviewDrawer'
import {DocViewer} from '../components/DocViewer'
import {PdfPages,usePhoneView} from '../components/PdfPages'
import {SortingPanel} from '../components/SortingPanel'
import {CloseAlert} from '../components/CloseAlert'
import {openSetupSection,routeFiles,takeInboxFiles} from '../lib/setupFiles'
import {RuleSuggestions} from '../components/RuleSuggestions'
import {NewParties} from '../components/NewParties'
import {MonthChips,inMonth,useSharedMonth} from '../components/MonthChips'
import {AiMark} from '../components/AiButton'
import {caseKind,labelFor,singularFor} from '../lib/docTypes'
import {evidenceUrl} from '../lib/evidence'
import {MAX_RULES,monthName,readRules,writeRules} from '../lib/clientSettings'
import {parseChart} from '../bookkeeping/ledger.mjs'
import type {PageId,ReviewItem} from '../types'

type Tab='needs'|'ready'|'failed'|'done'|'rejected'
/** Drops markdown stars and extra blank lines from AI text. */
const clean=(t='')=>t.replace(/\*\*/g,'').replace(/\n{3,}/g,'\n\n').trim()
/** "2026-12-08" → "8 Dec" (with the year when it isn't this year). */
const shortDate=(d='')=>{const m=d.match(/^(\d{4})-(\d{2})-(\d{2})/);if(!m)return '';const mon=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(m[2])-1];return `${Number(m[3])} ${mon}${m[1]===String(new Date().getFullYear())?'':` ${m[1]}`}`}
/** When the card came in: "6:03pm" today, else "8 Dec, 6:03pm" (with the year if it isn't this year). */
const whenAdded=(iso='')=>{const d=new Date(iso);if(Number.isNaN(d.getTime()))return '';const now=new Date()
 let h=d.getHours();const ap=h<12?'am':'pm';h=h%12||12
 const time=`${h}:${String(d.getMinutes()).padStart(2,'0')}${ap}`
 if(d.toDateString()===now.toDateString())return `Today, ${time}`
 return `${shortDate(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`)}, ${time}`}
const money=(amount:number,currency='MYR')=>`${currency==='MYR'?'RM':currency+' '}${Number(amount||0).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}`

function useCountUp(target:number){
 const [n,setN]=useState(0)
 useEffect(()=>{
  if(typeof requestAnimationFrame!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){setN(target);return}
  let raf=0;const t0=performance.now(),from=0
  const step=(t:number)=>{const p=Math.min(1,(t-t0)/900);setN(Math.round(from+(target-from)*(1-Math.pow(1-p,3))));if(p<1)raf=requestAnimationFrame(step)}
  raf=requestAnimationFrame(step);return()=>cancelAnimationFrame(raf)
 },[target])
 return n
}

export function Inbox({navigate}:{navigate:(p:PageId)=>void}){
 const {reviews,recordDetails,approveReview,rejectReview,activeClientId,clients}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const {upload,recheck,processing,stage,progress,failed,send,batch,clearBatch,stop}=useProcessor()
 const [checking,setChecking]=useState<string[]>([]),[cardErrors,setCardErrors]=useState<Record<string,string>>({})
 // "Done" shows on cards the AI just finished (new upload, checked again, or answered) until the user opens them.
 const loadedAt=useRef(Date.now())
 const [seen,setSeen]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem('bookai-seen-cards')||'[]')}catch{return []}})
 const markSeen=(id:string)=>setSeen(old=>{if(old.includes(id))return old;const next=[...old,id].slice(-500);try{localStorage.setItem('bookai-seen-cards',JSON.stringify(next))}catch{/* storage blocked */}return next})
 const isFresh=(r:ReviewItem)=>!seen.includes(r.id)&&(Boolean(r.updated)||Date.parse(r.queuedAt||'')>=loadedAt.current)
 const checkAgain=(items:ReviewItem[])=>{
  setProblem('');setCardErrors(e=>{const n={...e};for(const r of items)delete n[r.id];return n});const list=items.filter(r=>r.evidence),ids=list.map(r=>r.id)
  setChecking(c=>[...c,...ids])
  void recheck(list.map(r=>({id:r.id,evidence:r.evidence,filename:r.filename,mimeType:r.attachmentMimeType}))).catch(e=>{const m=e instanceof Error?e.message:'Could not check again.';if(items.length===1)setCardErrors(x=>({...x,[items[0].id]:m}));else setProblem(m)}).finally(()=>setChecking(c=>c.filter(id=>!ids.includes(id))))
 }
 const client=clients.find(c=>c.id===activeClientId)!
 const [tab,setTab]=useState<Tab>('needs'),[kind,setKind]=useState('all'),[open,setOpen]=useState(''),[drawer,setDrawer]=useState<ReviewItem|null>(null),[drag,setDrag]=useState(false),[problem,setProblem]=useState('')
 const fileRef=useRef<HTMLInputElement>(null),cameraRef=useRef<HTMLInputElement>(null)
 // Files wait here so the user can add a note before AI reads them.
 const [staged,setStaged]=useState<File[]>([]),[note,setNote]=useState('')
 const rules=readRules(state.contexts.policies)
 const saveRule=async(rule:string)=>{setProblem('');try{if(rules.includes(rule))return true;if(rules.length>=MAX_RULES)throw Error(`You have ${MAX_RULES} rules. Remove one in Client setup first.`);await act('context',{slot:'policies',content:writeRules(state.contexts.policies,[...rules,rule])});return true}catch(e){setProblem(e instanceof Error?e.message:'Could not save the rule.');return false}}

 const exported=useMemo(()=>new Set((state.exports||[]).flatMap(e=>e.documentIds)),[state.exports])
 const [month,setMonth]=useSharedMonth()
 const allRows=useMemo(()=>reviews.filter(r=>r.clientId===activeClientId).map(r=>{
  const c=state.cases.find(x=>x.id===r.id)
  return {...r,kind:c?caseKind(c):String(r.fields.kind||'miscellaneous')}
 }),[reviews,state.cases,activeClientId])
 const allDone=useMemo(()=>state.documents.filter(d=>d.status==='approved'&&!d.opening).slice().reverse().map(d=>recordDetails.find(r=>r.id===d.id)).filter(Boolean).map(r=>({...(r as ReviewItem),kind:String((r as ReviewItem).fields.kind||'miscellaneous')})),[state.documents,recordDetails])
 // Cards and done items for the month picked at the top (by document date).
 const rows=allRows.filter(r=>inMonth(month,r.date)),done=allDone.filter(r=>inMonth(month,r.date))
 const monthDates=[...allRows,...allDone.filter(d=>!exported.has(d.id))].map(r=>r.date)
 const needs=rows.filter(r=>r.exception),ready=rows.filter(r=>!r.exception)
 // Rejected by a person or by AI (duplicates). Cards replaced by an answer are not shown.
 const rejected=useMemo(()=>[
  ...state.cases.filter(c=>c.status==='rejected'&&c.rejectionReason!=='Replaced after your answer.').map(c=>{const d=(c.actions.find(a=>a.type==='document')?.payload||{}) as Record<string,unknown>;return{id:c.id,name:c.filename||String(d.reference||'Document'),detail:[d.party||c.fields.party,d.reference||c.fields.reference].filter(Boolean).join(' · '),reason:c.rejectionReason||'',at:c.queuedAt,
   party:String(d.party||c.fields.party||''),reference:String(d.reference||c.fields.reference||''),date:String(d.date||c.fields.date||''),amount:Number(d.amount||c.fields.amount||0),currency:String(d.currency||c.fields.currency||'MYR'),evidence:c.evidence||String(d.evidence||''),mime:c.mimeType||'',filename:c.filename||''}}),
  ...state.documents.filter(d=>d.status==='rejected').map(d=>({id:d.id,name:d.evidence.split('/').pop()||d.reference,detail:`${d.party} · ${d.reference}`,reason:d.note,at:d.date,
   party:d.party,reference:d.reference,date:d.date,amount:d.amount/100,currency:d.currency,evidence:d.evidence,mime:'',filename:d.evidence.split('/').pop()||''}))
 ].sort((a,b)=>String(b.at).localeCompare(String(a.at))),[state.cases,state.documents])
 const readyToExport=done.filter(d=>!exported.has(d.id)).length
 const total=readyToExport+rows.length
 const count=useCountUp(readyToExport)
 const list=tab==='needs'?needs:tab==='ready'?ready:tab==='done'?done:[]
 const kinds=[...new Set(list.map(r=>r.kind))]
 const shown=list.filter(r=>kind==='all'||r.kind===kind)
 // A card that names another waiting document (e.g. a credit note naming its invoice) gets a button to jump there.
 const relatedTo=(r:ReviewItem)=>rows.find(x=>x.id!==r.id&&String(x.reference||'').length>=4&&x.reference!=='Review request'&&`${r.explanation||''} ${r.warning||''}`.includes(x.reference))
 const goTo=(r:ReviewItem)=>{markSeen(r.id);setTab(r.exception?'needs':'ready');setKind('all');setOpen(r.id);setTimeout(()=>document.getElementById(`card-${r.id}`)?.scrollIntoView({behavior:'smooth',block:'start'}),80)}
 useEffect(()=>{setKind('all')},[tab])
 useEffect(()=>{if(!needs.length&&ready.length&&tab==='needs')setTab('ready')},[needs.length,ready.length])

 const setupReady=Boolean(state.contexts.profile.trim()&&state.contexts.glCodes.trim())
 const onFiles=(files:FileList|null)=>{if(files&&files.length)routeFiles(files,'inbox',p=>navigate(p),list=>setStaged(old=>[...old,...list].slice(0,50)));if(fileRef.current)fileRef.current.value='';if(cameraRef.current)cameraRef.current.value=''}
 useEffect(()=>{const take=()=>{const files=takeInboxFiles();if(files.length){clearBatch();setStaged(old=>[...old,...files].slice(0,50))}};take();window.addEventListener('bookai:inbox-files',take);return()=>window.removeEventListener('bookai:inbox-files',take)},[])
 const sendStaged=()=>{const list=staged,text=note;setStaged([]);setNote('');void upload(list,'auto',text)}
 const cancel=()=>{setStaged([]);setNote('')}
 const segments=[{n:readyToExport,c:'#0b0c0e',label:`${readyToExport} ready to export`},{n:ready.length,c:'#9aa0aa',label:`${ready.length} ready to approve`},{n:needs.length,c:'#1f2de6',label:`${needs.length} need you`},{n:failed.length,c:'#d9442f',label:`${failed.length} can't be read`}]

 return <>
  <div className="ui-head ui-rise">
   <div>
    <p className="ui-kicker">{client.name} · ready to export{month!=='all'?` · ${monthName(month)}`:''}</p>
    <h1 className="ui-h1 ui-h1--big"><span style={{color:'inherit',fontVariantNumeric:'tabular-nums'}}>{count}</span><span> / {total}</span></h1>
   </div>
   <button className="ui-btn ui-btn--primary ui-btn--lg" onClick={()=>navigate('export')}>Export to your accounting system<ArrowRight size={16}/></button>
  </div>

  {!setupReady&&<div className="ui-setup-first ui-rise">
   <span className="ui-ai-mark"><AiMark/></span>
   <div><strong>Set up {client.name} first</strong><small>AI needs the company details and chart of accounts before it can read documents. It takes about 5 minutes.</small></div>
   <button className="ui-btn ui-btn--primary" onClick={()=>navigate('setup')}>Go to Client setup<ArrowRight size={16}/></button>
  </div>}
  <CloseAlert state={state} currency={client?.currency||'MYR'} navigate={navigate}/>
  {batch?<SortingPanel batch={batch} onStop={stop} onClose={clearBatch} onMore={()=>{clearBatch();fileRef.current?.click()}}/>:
  <div className={`ui-drop ui-rise ${drag?'drag':''}`} style={{animationDelay:'.06s'}} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);onFiles(e.dataTransfer.files)}}>
   <div className="ui-drop__art" aria-hidden="true">
    <div style={{left:0,top:20,background:'#eef0f3'}}><span style={{width:'70%',background:'#c3c8d0'}}/><span style={{width:'90%',background:'#d5d9e0'}}/><span style={{width:'50%',background:'#d5d9e0'}}/><em style={{color:'#6b717c'}}>PDF</em></div>
    <div style={{left:44,top:0,background:'#eef0ff',boxShadow:'0 10px 24px rgba(31,45,230,.12)',animationDelay:'.5s'}}><span style={{width:'60%',background:'#9aa7ff'}}/><span style={{width:'85%',background:'#c7cdff'}}/><span style={{width:'70%',background:'#c7cdff'}}/><em style={{color:'#1f2de6'}}>JPG</em></div>
    <div style={{left:88,top:26,width:62,height:80,background:'#0b0c0e',animationDelay:'1s'}}><span style={{width:'70%',background:'#4a505b'}}/><span style={{width:'90%',background:'#3a3f47'}}/><em style={{color:'#9aa0aa'}}>XLSX</em></div>
   </div>
   <div style={{flex:'1 1 320px',minWidth:0,display:'flex',flexDirection:'column',gap:12}}>
    {staged.length&&!processing?<>
     <div style={{fontSize:22,fontWeight:500,letterSpacing:'-.03em'}}>{staged.length} file{staged.length===1?'':'s'} ready</div>
     <div className="ui-staged">{staged.map((f,i)=><span key={i} className="ui-staged__file">{/^image\//.test(f.type)&&<img src={URL.createObjectURL(f)} alt="" onLoad={e=>URL.revokeObjectURL((e.target as HTMLImageElement).src)}/>}<span>{f.name}</span><button aria-label={`Remove ${f.name}`} onClick={()=>setStaged(old=>old.filter((_,j)=>j!==i))}><X size={13}/></button></span>)}</div>
     <textarea className="ui-input ui-staged__note" rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="Add a note (optional), e.g. paid with company card, lunch with client" aria-label="Note for these files"/>
     <div className="ui-row">
      <button className="ui-btn ui-btn--primary" onClick={sendStaged}><Upload size={16}/>Upload</button>
      <button className="ui-btn ui-btn--white ui-touch" onClick={()=>cameraRef.current?.click()}><Camera size={16}/>Another photo</button>
      <button className="ui-btn ui-btn--white" onClick={()=>fileRef.current?.click()}>Add files</button>
      <button className="ui-btn ui-btn--ghost" onClick={cancel}>Cancel</button>
     </div>
    </>:processing?<>
     <div className="ui-spread"><span style={{fontSize:26,fontWeight:500,letterSpacing:'-.03em'}}>{stage||'Working'}…</span><span className="ui-mono" style={{color:'var(--accent)',fontSize:16}}>{progress}%</span></div>
     <div className="ui-progress"><i style={{width:`${Math.max(progress,6)}%`}}/></div>
     <span className="ui-small ui-muted">AI reads each file, sorts it, and puts it here for you to check.</span>
    </>:<>
     <div style={{fontSize:26,fontWeight:500,letterSpacing:'-.03em'}}>Drop documents here</div>
     <div className="ui-muted" style={{fontSize:14,lineHeight:1.5}}>Receipts, bills, invoices and bank statements, any month, all mixed together. AI sorts them by type and month.</div>
     <div className="ui-row"><button className="ui-btn ui-btn--primary ui-touch" onClick={()=>cameraRef.current?.click()}><Camera size={16}/>Take photo</button><button className="ui-btn ui-btn--dark" onClick={()=>fileRef.current?.click()}><Upload size={16}/>Browse files</button><span className="ui-small" style={{color:'var(--faint)'}}>PDF · JPG · PNG · XLSX · CSV · up to 3 MB each</span></div>
     {!state.documents.length&&!state.cases.length&&<span className="ui-small ui-muted">No documents yet? <a href="/samples/ABC-Company-Oct-2026-sample-pack.zip" download style={{color:'var(--accent)',fontWeight:500}}>Try with sample documents</a> (23 receipts and invoices + 1 bank statement). Unzip, then drop them here.</span>}
    </>}
   </div>
  </div>}
  <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={e=>onFiles(e.target.files)} aria-label="Take a photo"/>
  <input ref={fileRef} type="file" multiple hidden accept={acceptedFiles} onChange={e=>{onFiles(e.target.files);e.target.value=''}} aria-label="Upload documents"/>

  <div className="ui-rise" style={{animationDelay:'.1s',display:'flex',flexDirection:'column',gap:10}}>
   <div className="ui-bar" aria-hidden="true">{segments.filter(s=>s.n>0).map((s,i)=><i key={i} style={{flex:s.n,background:s.c,animationDelay:`${i*.15}s`}}/>)}{!segments.some(s=>s.n>0)&&<i style={{flex:1,background:'#d5d9e0'}}/>}</div>
   <div className="ui-row ui-small" style={{gap:20}}>{segments.map((s,i)=><span key={i} style={{color:s.n===0?'var(--faint)':i===2?'var(--accent)':i===3?'#b3321f':'var(--muted)',fontWeight:i===2?500:400}}>{s.label}</span>)}</div>
  </div>

  <div className="ui-section ui-rise" style={{animationDelay:'.14s'}}>
   <MonthChips dates={monthDates} month={month} onChange={setMonth}/>
   <div className="ui-pills" role="tablist">
    {([['needs',`Needs you ${needs.length}`],['ready',`Ready to approve ${ready.length}`],['failed',`Can't read ${failed.length}`],['done',`Done ${done.length}`],['rejected',`Rejected ${rejected.length}`]] as [Tab,string][]).map(([id,label])=><button key={id} role="tab" aria-selected={tab===id} className={tab===id?'active':''} onClick={()=>setTab(id)}>{label}</button>)}
   </div>
   {kinds.length>1&&<div className="ui-chips">
    <button className={kind==='all'?'active':''} onClick={()=>setKind('all')}>All<small>{list.length}</small></button>
    {kinds.map(k=><button key={k} className={kind===k?'active':''} onClick={()=>setKind(k)}>{labelFor(k)}<small>{list.filter(r=>r.kind===k).length}</small></button>)}
   </div>}
  </div>

  {problem&&problem!==bookError&&<div className="ui-alert" role="alert">{problem}</div>}
  {tab==='needs'&&needs.length>1&&<div className="ui-row" style={{justifyContent:'space-between'}}><span className="ui-small ui-muted">Changed Client setup? Let AI read these again.</span><button className="ui-btn ui-btn--soft ui-btn--sm" disabled={busy||processing} onClick={()=>checkAgain(needs)}>{checking.length>0?<><Loader2 size={14} className="ui-spin"/>Checking {checking.length}…</>:`Check all ${needs.length} again`}</button></div>}
  <RuleSuggestions onOpenRules={()=>navigate('rules')}/>
  <NewParties/>

  <div style={{display:'flex',flexDirection:'column',gap:8}}>
   {tab==='rejected'?(rejected.length?rejected.map((r,i)=><RejectedRow key={r.id} item={r} index={i} open={open===r.id} onToggle={()=>setOpen(o=>o===r.id?'':r.id)}/>):<div className="ui-empty">Nothing rejected.</div>)
   :tab==='failed'?(failed.length?failed.map((f,i)=><div key={i} className="ui-item ui-rise" style={{animationDelay:`${i*.04}s`}}><div className="ui-item__row" style={{cursor:'default'}}>
     <span className="ui-icon-badge" style={{background:'var(--danger-soft)',color:'#b3321f'}}>!</span>
     <span style={{flex:1,minWidth:0}}><span style={{display:'block',fontSize:15,fontWeight:500}}>{f.name}</span><span className="ui-small ui-muted">{f.reason}</span></span>
     <button className="ui-btn ui-btn--sm" onClick={()=>fileRef.current?.click()}>Upload again</button>
    </div></div>):<div className="ui-empty">Nothing failed. Every file was read.</div>)
   :shown.length?shown.map((r,i)=><InboxRow key={r.id} item={r} index={i} open={open===r.id} done={tab==='done'} exported={exported.has(r.id)}
     onToggle={()=>{markSeen(r.id);setOpen(o=>o===r.id?'':r.id)}} fresh={tab!=='done'&&isFresh(r)}
     onReview={()=>setDrawer(r)}
     onApprove={()=>approveReview(r.id,true)}
     onReject={reason=>rejectReview(r.id,reason)}
     onReply={(text,tapped)=>send(text,'auto',{answering_case:{id:r.id,question:r.explanation,party:r.party,reference:r.reference,fields:r.fields,actions:r.actions,evidence:r.evidence,filename:r.filename,mimeType:r.attachmentMimeType,userNote:r.userNote,sourceText:r.sourceText,thread:[...(r.thread||[]),...(r.explanation?[{from:'ai' as const,text:r.explanation}]:[]),{from:'you' as const,text}]}}).then(res=>{if(!res)throw Error('Could not send the answer. Try again.');const party=r.party&&r.party!=='Bookkeeping case'?r.party:'',ai=typeof res?.learned_rule==='string'?res.learned_rule.trim():'';const rule=ai||(tapped&&party&&!/reject/i.test(text)?`${party}: ${text}`:'');if(rule&&!rules.includes(rule))void act('rule-suggest',{text:rule,party,caseId:r.id},undefined,true).catch(()=>{})})}
     onSaveRule={saveRule}
     onRecheck={()=>checkAgain([r])} checking={checking.includes(r.id)} related={relatedTo(r)} onGoTo={goTo} outsideError={cardErrors[r.id]||''}
     busy={checking.includes(r.id)} chart={state.contexts.glCodes} rules={rules}
    />)
   :<div className="ui-empty">{tab==='needs'?'All clear. Nothing needs you right now.':tab==='ready'?'Nothing waiting for approval.':'No approved documents yet.'}</div>}
  </div>
  <ReviewDrawer item={drawer} onClose={()=>setDrawer(null)} onApprove={approveReview} onReject={rejectReview}/>
 </>
}

function InboxRow({item,index,open,done,exported,fresh,onToggle,onReview,onApprove,onReject,onReply,onSaveRule,onRecheck,checking,outsideError,busy,chart,rules,related,onGoTo}:{related?:ReviewItem;onGoTo?:(r:ReviewItem)=>void;fresh?:boolean;item:ReviewItem&{kind:string};index:number;open:boolean;done:boolean;exported:boolean;onToggle:()=>void;onReview:()=>void;onApprove:()=>Promise<void>;onReject:(reason:string)=>Promise<void>;onReply:(text:string,tapped?:boolean)=>Promise<unknown>;onSaveRule:(rule:string)=>Promise<unknown>;onRecheck:()=>void;checking:boolean;outsideError:string;busy:boolean;chart:string;rules:string[]}){
 const [url,setUrl]=useState<string>(),[reply,setReply]=useState(''),[big,setBig]=useState(false),[approving,setApproving]=useState(false)
 const phone=usePhoneView()
 // Cards the AI couldn't name yet show the file name instead of "Bookkeeping case".
 const title=item.party&&item.party!=='Bookkeeping case'?item.party:(item.filename||'').replace(/\.[a-z0-9]+$/i,'')||'Document'
 const [rejecting,setRejecting]=useState(false),[why,setWhy]=useState(''),[sent,setSent]=useState('')
 const [err,setErr]=useState('')
 const working=Boolean(sent)||busy // only this card's own AI work locks this card
 // Errors show on the card they belong to, under its buttons.
 const attempt=(f:()=>Promise<unknown>)=>{setErr('');setApproving(true);return f().catch(e=>setErr(e instanceof Error?e.message:'That did not work.')).finally(()=>setApproving(false))}
 const answer=(t:string,tapped=false)=>{setErr('');setSent(t);setReply('');void onReply(t,tapped).catch(e=>setErr(e instanceof Error?e.message:'Could not send the answer.')).finally(()=>setSent(''))}
 useEffect(()=>{let live=true;if(open)void evidenceUrl(item.evidence).then(u=>{if(live)setUrl(u)});return()=>{live=false}},[open,item.evidence])
 const journal=item.actions?.find(a=>a.type==='journal')
 const accounts=useMemo(()=>{try{return parseChart(chart)}catch{return new Map()}},[chart])
 // Accounts come straight from the proposed journals, so they always match what will be posted.
 const entryLines=(item.actions||[]).filter(a=>a.type==='journal').flatMap(a=>(a.payload.lines as {code?:string;debit?:string|null;credit?:string|null}[]|undefined)||[]).map(l=>{const dr=Number(l.debit||0),code=String(l.code||'');return{side:dr>0?'Debit':'Credit',code,name:accounts.get(code)?.name||'',amount:dr>0?dr:Number(l.credit||0)}}).filter(l=>l.code&&l.amount>0)
 // The message without its "Entry:" lines (shown above as Accounts), one sentence per line.
 const said=clean(item.explanation).split('\n').map(l=>l.trim()).filter(l=>l&&!/^Entry\b/i.test(l)).flatMap(l=>/^\d+[.)]\s/.test(l)?[l]:l.split(/(?<=\.)\s+(?=[A-Z])/))
 const firstDebit=(journal?.payload.lines as {code?:string;debit?:string}[]|undefined)?.find(l=>Number(l.debit||0)>0)?.code
 const debitAccount=firstDebit?accounts.get(String(firstDebit)):undefined
 const rule=item.party&&debitAccount&&debitAccount.type==='Expense'?`${item.party} is always ${debitAccount.code} ${debitAccount.name}`:''
 const status=done?(exported?'Exported':'Ready to export'):item.exception?'Needs you':'Ready to approve'
 const firstLine=(t='')=>clean(t).split(/(?<=\.)\s|\n/)[0]
 const issue=item.exception?(firstLine(item.missing?.[0]||item.warning)||'AI has a question.'):done?status:firstLine(item.explanation)
 const kindOfFile=item.attachmentMimeType||(/\.pdf$/i.test(item.filename)?'application/pdf':/\.(jpe?g|png|webp)$/i.test(item.filename)?'image/':'')
 const notes=[...(item.missing||[]),...(item.missing?.length?[]:(item.warning?[item.warning]:[]))].map(clean).filter(Boolean).slice(0,3)
 return <div id={`card-${item.id}`} className={`ui-item ui-rise ${open?'open':''}`} style={{animationDelay:`${.05+index*.04}s`}}>
  <button className="ui-item__row" onClick={onToggle} aria-expanded={open}>
   <span className="ui-icon-badge">{(title.match(/[a-z]/i)?.[0]||'?').toUpperCase()}</span>
   <span style={{flex:1,minWidth:0}}>
    <span style={{display:'block',fontSize:15,fontWeight:500,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{title}</span>
    <span style={{display:'block',fontSize:13,color:'var(--muted)',marginTop:2,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}><b style={{fontWeight:500,color:'var(--ink)'}}>{singularFor(item.kind)}</b> · {issue}</span>
   </span>
   {working?<span className="ui-state ui-state--busy" aria-label="AI is processing this card"><Loader2 size={12} className="ui-spin"/>Processing</span>
   :fresh&&!done?<span className="ui-state ui-state--done" title={item.updated==='answer'?'Updated after your answer':item.updated?'AI checked again':'AI finished reading this file'}>Done</span>:null}
   <span className="ui-small ui-item__date" style={{color:'var(--faint)',flex:'none',width:118,textAlign:'right'}} title={item.date?`Document date ${item.date}`:undefined}>{whenAdded(item.queuedAt)}</span>
   <span className="ui-mono" style={{fontSize:14,flex:'none',width:120,textAlign:'right'}}>{item.amount?money(item.amount,item.currency):''}</span>
   <span className={`ui-dot ${item.exception&&!done?'ui-dot--accent ui-pulse':''}`} style={{marginLeft:8}} aria-label={status}/>
  </button>
  {open&&<div className="ui-item__body ui-rise">
   <div className="ui-preview ui-preview--doc">
    {url&&kindOfFile.startsWith('image/')?<img src={url} alt={`Original ${item.filename}`}/>
    :url&&kindOfFile==='application/pdf'?(phone?<PdfPages url={url} title={`Original ${item.filename}`} maxPages={3}/>:<iframe src={`${url}#toolbar=0&view=FitH`} title={`Original ${item.filename}`}/>)
    :<div className="ui-paper">
     <div style={{fontWeight:500,fontSize:12,color:'#0b0c0e'}}>{item.party}</div>
     <div>{item.reference}</div><div>{item.date}</div>
     <div style={{borderTop:'1px dashed #c3c8d0',margin:'8px 0'}}/>
     <div style={{display:'flex',justifyContent:'space-between',fontWeight:500,color:'#0b0c0e'}}><span>Total</span><span>{money(item.amount,item.currency)}</span></div>
     {!item.evidence&&<div className="ui-small ui-muted" style={{marginTop:8}}>No file stored</div>}
    </div>}
    {url&&<div className="ui-preview__tools">
     <button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>setBig(true)}><Maximize2 size={13}/>Expand</button>
     <a className="ui-btn ui-btn--white ui-btn--sm" href={url} target="_blank" rel="noreferrer"><ExternalLink size={13}/>Open</a>
    </div>}
   </div>
   {big&&item.evidence&&<DocViewer evidence={item.evidence} title={item.filename} onClose={()=>setBig(false)}/>}
   <div style={{flex:'1 1 320px',minWidth:0,display:'flex',flexDirection:'column',gap:14}}>
    <div className="ui-row"><span className="ui-tag">{singularFor(item.kind)}</span>{item.confidence!==null&&<span className="ui-tag">{item.confidence}% sure</span>}<span className={`ui-tag ${item.exception&&!done?'ui-tag--accent':''}`}>{status}</span></div>
    <dl className="ui-fields">
     {item.party&&item.party!=='Bookkeeping case'&&<><dt>Party</dt><dd>{item.party}</dd></>}
     {item.reference&&<><dt>Reference</dt><dd>{item.reference}</dd></>}
     {item.date&&<><dt>Date</dt><dd>{item.date}</dd></>}
     {item.amount>0&&<><dt>Amount</dt><dd className="ui-mono">{money(item.amount,item.currency)}</dd></>}
     <dt>File</dt><dd>{item.filename}</dd>
     {item.userNote&&<><dt>Your note</dt><dd>{item.userNote}</dd></>}
    </dl>
    {entryLines.length>0&&<div className="ui-entry">
     <span className="ui-entry__title">Accounts</span>
     {entryLines.map((l,i)=><div key={i} className="ui-entry__row"><span className={`ui-entry__side ${l.side==='Debit'?'dr':'cr'}`}>{l.side}</span><span className="ui-entry__acct"><b className="ui-mono">{l.code}</b> {l.name}</span><span className="ui-mono">{money(l.amount,item.currency)}</span></div>)}
    </div>}
    {!done&&(item.thread||[]).length>0&&<div className="ui-thread">{item.thread!.map((m,i)=><div key={i} className={`ui-thread__msg ui-thread__msg--${m.from}`}>{m.text}</div>)}</div>}
    {item.explanation&&<div className="ui-ai-note"><span className="ui-ai-mark" aria-label="AI"><AiMark size={14}/></span><div className="ui-ai-note__text">
     {said.map((line,i)=>/^\d+[.)]\s/.test(line)?null:<p key={i}>{line}</p>)}
     {said.some(l=>/^\d+[.)]\s/.test(l))&&<ol>{said.filter(l=>/^\d+[.)]\s/.test(l)).map((l,i)=><li key={i}>{l.replace(/^\d+[.)]\s*/,'')}</li>)}</ol>}
    </div></div>}
    {!done&&notes.length>0&&<ul className="ui-ai-missing">{notes.map((n,i)=><li key={i}>{n}</li>)}</ul>}
    {item.exception&&!done&&!sent&&(item.options||[]).length>0&&<div className="ui-answers">{item.options!.map(o=><button key={o} type="button" className="ui-btn ui-btn--soft ui-btn--sm" disabled={working} onClick={()=>answer(o,true)}>{o}</button>)}</div>}
    {item.exception&&!done&&<form className="ui-composer" onSubmit={e=>{e.preventDefault();if(reply.trim())answer(reply.trim())}}><input value={reply} onChange={e=>setReply(e.target.value)} placeholder="Answer the AI, e.g. yes it's a part payment" aria-label="Answer the AI" disabled={working}/><button className="ui-send" type="submit" disabled={working||!reply.trim()} aria-label="Send answer"><ArrowUp size={16}/></button></form>}
    {sent&&<div className="ui-thread"><div className="ui-thread__msg ui-thread__msg--you">{sent}</div><div className="ui-small ui-muted">AI is checking your answer…</div></div>}
    {done?<div className="ui-row"><button className="ui-btn ui-btn--sm" onClick={onReview}>Details</button></div>
    :<>
     <div className="ui-row">
      <button className="ui-btn ui-btn--dark" disabled={approving||working||!item.actions?.length} title={item.actions?.length?(item.exception?'Approve as the AI proposed it':'Approve'):'Nothing to approve. Answer the AI or reject it.'} onClick={()=>void attempt(onApprove)}>Approve</button>
      <button className="ui-btn ui-btn--sm" disabled={approving} onClick={()=>setRejecting(r=>!r)}>Reject</button>
      <button className="ui-btn ui-btn--sm" onClick={onReview}>Full review</button>
      {item.exception&&item.evidence&&<button className="ui-btn ui-btn--sm" disabled={working} onClick={onRecheck} title="Read the file again with the current Client setup">{checking?<><Loader2 size={14} className="ui-spin"/>Checking…</>:'Check again'}</button>}
      {rule&&!rules.includes(rule)&&<button className="ui-btn ui-btn--soft ui-btn--sm" disabled={busy} onClick={()=>void onSaveRule(rule)} title="Save as a rule for this client">Save rule: {item.party} → {debitAccount?.code}</button>}
     </div>
     {rejecting&&<div className="ui-row ui-reject">
      <span className="ui-small ui-muted">Why?</span>
      {['Duplicate','Wrong company','Not a bill or receipt','Personal expense'].map(r=><button key={r} className="ui-btn ui-btn--soft ui-btn--sm" disabled={approving} onClick={()=>void attempt(()=>onReject(r)).then(()=>setRejecting(false))}>{r}</button>)}
      <form className="ui-row" onSubmit={e=>{e.preventDefault();const r=why.trim();if(!r)return;void attempt(()=>onReject(r)).then(()=>{setRejecting(false);setWhy('')})}}><input className="ui-input" style={{width:170}} value={why} onChange={e=>setWhy(e.target.value)} placeholder="Other reason" aria-label="Other reason"/></form>
     </div>}
     {(err||outsideError)&&<div className="ui-card-error" role="alert">{err||outsideError}</div>}
     {!done&&related&&onGoTo&&<div className="ui-row"><button className="ui-btn ui-btn--soft ui-btn--sm" onClick={()=>onGoTo(related)}>Go to {related.reference}</button></div>}
    </>}
   </div>
  </div>}
 </div>
}

/** A rejected card: tap to open the original file and see why it was rejected. */
function RejectedRow({item,index,open,onToggle}:{item:{id:string;name:string;detail:string;reason:string;party:string;reference:string;date:string;amount:number;currency:string;evidence:string;mime:string;filename:string};index:number;open:boolean;onToggle:()=>void}){
 const [url,setUrl]=useState<string>(),[big,setBig]=useState(false)
 const phone=usePhoneView()
 useEffect(()=>{let live=true;if(open&&item.evidence)void evidenceUrl(item.evidence).then(u=>{if(live)setUrl(u)});return()=>{live=false}},[open,item.evidence])
 const kindOfFile=item.mime||(/\.pdf$/i.test(item.filename)?'application/pdf':/\.(jpe?g|png|webp|heic)$/i.test(item.filename)?'image/':'')
 return <div className={`ui-item ui-rise ${open?'open':''}`} style={{animationDelay:`${index*.04}s`}}>
  <button className="ui-item__row" onClick={onToggle} aria-expanded={open}>
   <span className="ui-icon-badge" style={{background:'var(--line)',color:'var(--muted)'}}><X size={14}/></span>
   <span style={{flex:1,minWidth:0}}><span style={{display:'block',fontSize:15,fontWeight:500,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{item.name}</span><span className="ui-small ui-muted" style={{display:'block',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:open?'normal':'nowrap'}}>{[item.detail,item.reason].filter(Boolean).join(' · ')}</span></span>
   {item.amount>0&&<span className="ui-mono" style={{fontSize:14,flex:'none',textAlign:'right'}}>{money(item.amount,item.currency)}</span>}
  </button>
  {open&&<div className="ui-item__body ui-rise">
   <div className="ui-preview ui-preview--doc">
    {url&&kindOfFile.startsWith('image/')?<img src={url} alt={`Original ${item.filename}`}/>
    :url&&kindOfFile==='application/pdf'?(phone?<PdfPages url={url} title={`Original ${item.filename}`} maxPages={3}/>:<iframe src={`${url}#toolbar=0&view=FitH`} title={`Original ${item.filename}`}/>)
    :<div className="ui-paper"><div className="ui-small ui-muted">{item.evidence?(url?'Preview not available. Tap Open.':'Loading file…'):'No file stored'}</div></div>}
    {url&&<div className="ui-preview__tools">
     <button className="ui-btn ui-btn--white ui-btn--sm" onClick={()=>setBig(true)}><Maximize2 size={13}/>Expand</button>
     <a className="ui-btn ui-btn--white ui-btn--sm" href={url} target="_blank" rel="noreferrer"><ExternalLink size={13}/>Open</a>
    </div>}
   </div>
   {big&&item.evidence&&<DocViewer evidence={item.evidence} title={item.filename||item.name} onClose={()=>setBig(false)}/>}
   <div style={{flex:'1 1 320px',minWidth:0,display:'flex',flexDirection:'column',gap:14}}>
    <div className="ui-row"><span className="ui-tag">Rejected</span></div>
    <dl className="ui-fields">
     {item.party&&<><dt>Party</dt><dd>{item.party}</dd></>}
     {item.reference&&<><dt>Reference</dt><dd>{item.reference}</dd></>}
     {item.date&&<><dt>Date</dt><dd>{item.date}</dd></>}
     {item.amount>0&&<><dt>Amount</dt><dd className="ui-mono">{money(item.amount,item.currency)}</dd></>}
     {item.filename&&<><dt>File</dt><dd>{item.filename}</dd></>}
     {item.reason&&<><dt>Reason</dt><dd>{clean(item.reason)}</dd></>}
    </dl>
   </div>
  </div>}
 </div>
}
