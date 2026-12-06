import {useMemo,useRef,useState} from 'react'
import {Check,ChevronDown,Plus,Trash2,Upload,X} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {OpeningBalances} from '../components/OpeningBalances'
import {AiMark} from '../components/AiButton'
import {readRules,readSection,readSetting,softwareName,softwares,writeRules,writeSection,writeSetting} from '../lib/clientSettings'
import {partyList} from '../lib/exporters'
import {exportGuides} from '../lib/exportGuides'
import {glTable,glType,guessColumns,keyAccounts,keyAccountsBody,listKinds,partyTable,readGrid,readKeyAccounts,rowsFrom,taxTable,type ListKind} from '../lib/listImport'

type Draft={kind:ListKind;file:string;grid:string[][];cols:ReturnType<typeof guessColumns>}
const companyFields=[
 {key:'company',label:'Company name'},
 {key:'registration_no',label:'SSM number'},
 {key:'financial_year_end',label:'Financial year end',placeholder:'31 December'},
 {key:'sst_registered',label:'SST registered',options:['no','yes']},
 {key:'basis',label:'Accounting basis',options:['accrual','cash']},
]

export function ClientSetup(){
 const {activeClientId,clients}=useApp()
 const {state,act,busy,error:bookError}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const ctx=state.contexts
 const software=readSetting(ctx.profile,'accounting_software')
 const fileRef=useRef<HTMLInputElement>(null),uploadKind=useRef<ListKind>('gl')
 const [draft,setDraft]=useState<Draft|null>(null),[problem,setProblem]=useState(''),[saved,setSaved]=useState('')
 const [company,setCompany]=useState<Record<string,string>>(()=>Object.fromEntries(companyFields.map(f=>[f.key,readSetting(ctx.profile,f.key)||(f.key==='company'?client?.name||'':f.key==='sst_registered'?(client?.taxRegime==='SST'?'yes':'no'):f.options?.[0]||'')])))
 const [keys,setKeys]=useState<Record<string,string>>(()=>{
  const found=readKeyAccounts(ctx.glCodes)
  try{const chart=[...parseChart(ctx.glCodes).values()];for(const k of keyAccounts)if(!found[k.id]){const hit=chart.find(a=>a.active&&a.type===k.type&&k.re.test(a.name));if(hit)found[k.id]=hit.code}}catch{/* no chart yet */}
  return found
 })
 const [bankName,setBankName]=useState(()=>Object.keys(state.controlAccounts?.banks||{})[0]||[...new Set(state.bankRows.map(r=>r.account))][0]||'Main bank')
 const [rule,setRule]=useState(''),[advanced,setAdvanced]=useState(false),[howTo,setHowTo]=useState<ListKind|null>(null),[open,setOpen]=useState<string|null>(null),[more,setMore]=useState(false),[pickedSw,setPickedSw]=useState(software)
 const [done,setDone]=useState<Record<string,boolean>>(()=>{try{return JSON.parse(localStorage.getItem(`bookai-setup:${activeClientId}`)||'{}')}catch{return {}}})

 const accounts=useMemo(()=>{try{return [...parseChart(ctx.glCodes).values()].filter(a=>a.active)}catch{return []}},[ctx.glCodes])
 const counts:Record<ListKind,number>={gl:accounts.length,suppliers:partyList(ctx.vendors,'Suppliers').size,customers:partyList(ctx.vendors,'Customers').size,tax:readSection(ctx.policies,'Tax codes').split('\n').filter(l=>/^\|/.test(l)&&!/^\|\s*-|Code/.test(l)).length}
 const rules=readRules(ctx.policies)
 const missingKeys=keyAccounts.filter(k=>k.required&&!keys[k.id])
 const steps=[
  {label:'Company details',ok:Boolean(readSetting(ctx.profile,'company')&&software)},
  {label:'Chart of accounts',ok:counts.gl>0},
  {label:'Suppliers and customers',ok:counts.suppliers+counts.customers>0},
  {label:'Key accounts',ok:missingKeys.length===0&&Boolean(readSection(ctx.glCodes,'Key accounts'))},
 ]
 const ready=steps.every(s=>s.ok)

 async function run(f:()=>Promise<unknown>,msg=''){setProblem('');setSaved('');try{await f();if(msg)setSaved(msg);return true}catch(e){setProblem(e instanceof Error?e.message:'That did not work.');return false}}
 const tick=(id:string)=>{const next={...done,[id]:!done[id]};setDone(next);try{localStorage.setItem(`bookai-setup:${activeClientId}`,JSON.stringify(next))}catch{/* private mode */}}

 const saveCompany=(sw=software)=>run(async()=>{
  let text=ctx.profile.trim()?ctx.profile:`# ${company.company||client?.name||'Company'}\n`
  for(const f of companyFields)if(company[f.key])text=writeSetting(text,f.key,company[f.key])
  if(sw)text=writeSetting(text,'accounting_software',sw)
  await act('context',{slot:'profile',content:text})
 },'Saved. AI will use this for every document.')

 const pickFile=(kind:ListKind)=>{uploadKind.current=kind;fileRef.current?.click()}
 const load=(file?:File)=>run(async()=>{if(!file)return;const grid=await readGrid(file);if(grid.length<2)throw Error('That file has no rows.');setDraft({kind:uploadKind.current,file:file.name,grid,cols:guessColumns(grid)})})
 const draftRows=draft?rowsFrom(draft.grid,draft.cols):[]
 const saveDraft=()=>run(async()=>{
  if(!draft||!draftRows.length)throw Error('No rows with both a code and a name.')
  if(draft.kind==='gl'){
   let text=ctx.glCodes.trim()?ctx.glCodes:`# Chart of accounts\n\nSoftware: ${softwareName(software)}\nSource: ${draft.file}`
   text=writeSection(text.split(/\r?\n/).filter(l=>!/^\s*\|/.test(l)).join('\n'),'Full list',glTable(draftRows))
   const detected={...keys}
   for(const k of keyAccounts)if(!detected[k.id]){const hit=draftRows.find(r=>k.re.test(r.name)&&glType(r.type,r.name)===k.type);if(hit)detected[k.id]=hit.code}
   setKeys(detected)
   await act('context',{slot:'glCodes',content:text})
  }else if(draft.kind==='tax')await act('context',{slot:'policies',content:writeSection(ctx.policies,'Tax codes',taxTable(draftRows))})
  else await act('context',{slot:'vendors',content:writeSection(ctx.vendors,draft.kind==='suppliers'?'Suppliers':'Customers',partyTable(draftRows))})
  setDraft(null)
 },`Saved ${draftRows.length} rows.`)

 const saveKeys=()=>run(async()=>{
  if(missingKeys.length)throw Error(`Pick: ${missingKeys.map(k=>k.label).join(', ')}.`)
  await act('context',{slot:'glCodes',content:writeSection(ctx.glCodes,'Key accounts',keyAccountsBody(keys))})
  if(keys.debtors&&state.controlAccounts?.customer!==keys.debtors)await act('control-map',{role:'customer',code:keys.debtors})
  if(keys.creditors&&state.controlAccounts?.supplier!==keys.creditors)await act('control-map',{role:'supplier',code:keys.creditors})
  if(keys.bank&&bankName.trim()&&state.controlAccounts?.banks?.[bankName.trim()]!==keys.bank)await act('control-map',{role:'bank',account:bankName.trim(),code:keys.bank})
 },'Key accounts saved.')
 const setRules=(next:string[])=>run(()=>act('context',{slot:'policies',content:writeRules(ctx.policies,next)}))

 const stepOk={company:steps[0].ok,lists:counts.gl>0&&counts.suppliers+counts.customers>0,keys:steps[3].ok}
 const current=open??(!stepOk.company?'company':!stepOk.lists?'lists':!stepOk.keys?'keys':null)
 const toggle=(id:string)=>setOpen(current===id?'':id)
 const keySummary=keyAccounts.filter(k=>keys[k.id]).map(k=>`${k.label} ${keys[k.id]}`)
 const Head=({id,n,title,sub,ok}:{id:string;n:number;title:string;sub:string;ok?:boolean})=><button className="ui-step-head" aria-expanded={current===id} onClick={()=>toggle(id)}>
  <span className={`ui-step-num${ok?' ok':''}`}>{ok?<Check size={14}/>:n}</span>
  <span className="ui-step-text"><strong>{title}</strong><small>{sub}</small></span>
  <ChevronDown size={18} className="ui-step-chev"/>
 </button>
 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name}</p><h1 className="ui-h1">Client setup</h1></div>
   <div className={`ui-ready${ready?' on':''}`}><span className="ui-ai-mark"><AiMark/></span>{ready?'AI is ready for this client':`${steps.filter(s=>s.ok).length} of ${steps.length} done`}</div>
  </div>
  {problem&&problem!==bookError&&<div className="ui-alert">{problem}</div>}
  {saved&&<div className="ui-alert ui-alert--info">{saved}</div>}

  <div className={`ui-card ui-step-card${current==='company'?' open':''}`}>
   <Head id="company" n={1} title="Company" ok={stepOk.company} sub={stepOk.company?`${company.company} · ${softwareName(software)}`:'Name and accounting software'}/>
   {current==='company'&&<div className="ui-step-body">
    <label className="ui-field">Accounting software</label>
    <div className="ui-chips ui-chips--wrap">{softwares.map(sw=><button key={sw.id} className={pickedSw===sw.id?'active':''} onClick={()=>setPickedSw(sw.id)}>{sw.name}</button>)}</div>
    <div className="ui-form__grid">
     <label className="ui-field">Company name<input className="ui-input" value={company.company} onChange={e=>setCompany({...company,company:e.target.value})}/></label>
     <label className="ui-field">SST registered<select className="ui-select" value={company.sst_registered} onChange={e=>setCompany({...company,sst_registered:e.target.value})}><option value="no">No</option><option value="yes">Yes</option></select></label>
    </div>
    <button type="button" className="ui-link" onClick={()=>setMore(v=>!v)}>{more?'Fewer details':'More details (optional)'}</button>
    {more&&<div className="ui-form__grid">
     <label className="ui-field">SSM number<input className="ui-input" value={company.registration_no} onChange={e=>setCompany({...company,registration_no:e.target.value})}/></label>
     <label className="ui-field">Financial year end<input className="ui-input" value={company.financial_year_end} placeholder="31 December" onChange={e=>setCompany({...company,financial_year_end:e.target.value})}/></label>
     <label className="ui-field">Accounting basis<select className="ui-select" value={company.basis} onChange={e=>setCompany({...company,basis:e.target.value})}><option value="accrual">Accrual (most companies)</option><option value="cash">Cash</option></select></label>
    </div>}
    <div className="ui-row"><button className="ui-btn ui-btn--dark" disabled={busy||!pickedSw||!company.company} onClick={()=>void saveCompany(pickedSw).then(ok=>{if(ok)setOpen(null)})}>Save and continue</button>{!pickedSw&&<span className="ui-hint">Pick the software first.</span>}</div>
   </div>}
  </div>

  <div className={`ui-card ui-step-card${current==='lists'?' open':''}`}>
   <Head id="lists" n={2} title={`Lists from ${software?softwareName(software):'the accounting software'}`} ok={stepOk.lists} sub={stepOk.lists?`${counts.gl} accounts · ${counts.suppliers} suppliers · ${counts.customers} customers`:'Chart of accounts, suppliers and customers'}/>
   {current==='lists'&&<div className="ui-step-body">
    <p className="ui-hint">Download each list from {software?softwareName(software):'the software'} and upload it here. Press How? for the steps.</p>
    <div className="ui-filelist ui-lists">{listKinds.map(k=><div key={k.id} className={`ui-listrow${k.id==='tax'?' optional':''}`}>
     <span className={`ui-step-num sm${counts[k.id]?' ok':''}`}>{counts[k.id]?<Check size={12}/>:''}</span>
     <span className="ui-step-text"><strong>{k.label}{k.id==='tax'?' (optional)':''}</strong><small>{counts[k.id]?`${counts[k.id]} loaded`:'Not uploaded'}</small></span>
     <button className={`ui-btn ui-btn--ghost ui-btn--sm${howTo===k.id?' is-on':''}`} onClick={()=>setHowTo(howTo===k.id?null:k.id)}>How?</button>
     <button className="ui-btn ui-btn--white ui-btn--sm" disabled={busy} onClick={()=>pickFile(k.id)}><Upload size={14}/>{counts[k.id]?'Replace':'Upload'}</button>
    </div>)}</div>
   {howTo&&<div className="ui-howto">
    <strong>How to get the {listKinds.find(k=>k.id===howTo)?.label.toLowerCase()} from {software?softwareName(software):'your accounting system'}</strong>
    {!software&&<p className="ui-hint">Pick the accounting software in step 1 to see exact steps.</p>}
    <ol>{(exportGuides[software||'generic-journal']?.steps[howTo]||exportGuides['generic-journal'].steps[howTo]||[]).map(step=><li key={step}>{step}</li>)}</ol>
    {exportGuides[software]?.tip&&<p className="ui-hint">{exportGuides[software].tip}</p>}
    <div className="ui-row"><button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy} onClick={()=>pickFile(howTo)}><Upload size={14}/>Upload the file</button><span className="ui-hint">Menu names can differ a little between versions.</span></div>
   </div>}
   <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.txt" onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/>
   {draft&&<div className="ui-preview-list">
    <div className="ui-spread"><strong>{draft.file} · {listKinds.find(k=>k.id===draft.kind)?.label}</strong><button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Cancel" onClick={()=>setDraft(null)}><X size={15}/></button></div>
    <div className="ui-form__grid">
     {(['code','name',...(draft.kind==='gl'?['type']:draft.kind==='tax'?['rate']:[])] as const).map(c=><label key={c} className="ui-field">{c==='code'?'Code column':c==='name'?'Name column':c==='type'?'Type column':'Rate column'}
      <select className="ui-select" value={draft.cols[c as 'code']} onChange={e=>setDraft({...draft,cols:{...draft.cols,[c]:Number(e.target.value)}})}>
       {c!=='code'&&c!=='name'&&<option value={-1}>None</option>}{(draft.grid[draft.cols.headerAt]||[]).map((h,i)=><option key={i} value={i}>{h||`Column ${i+1}`}</option>)}
      </select></label>)}
    </div>
    <div className="ui-scroll"><table className="ui-table"><thead><tr><th>Code</th><th>Name</th>{draft.kind==='gl'&&<th>Type</th>}{draft.kind==='tax'&&<th>Rate</th>}</tr></thead>
     <tbody>{draftRows.slice(0,6).map((r,i)=><tr key={i}><td className="ui-mono">{r.code}</td><td>{r.name}</td>{draft.kind==='gl'&&<td>{glType(r.type,r.name)}</td>}{draft.kind==='tax'&&<td>{r.rate}</td>}</tr>)}</tbody></table></div>
    <div className="ui-row"><button className="ui-btn ui-btn--primary" disabled={busy||!draftRows.length} onClick={saveDraft}>Save {draftRows.length} rows</button><span className="ui-hint">This replaces the current {listKinds.find(k=>k.id===draft.kind)?.label.toLowerCase()}.</span></div>
   </div>}
   </div>}
  </div>

  <div className={`ui-card ui-step-card${current==='keys'?' open':''}`}>
   <Head id="keys" n={3} title="Key accounts" ok={stepOk.keys} sub={stepOk.keys?keySummary.slice(0,3).join(' · ')+(keySummary.length>3?' …':''):accounts.length?`AI picked ${keySummary.length} for you. Check and save.`:'Upload the chart of accounts first'}/>
   {current==='keys'&&<div className="ui-step-body">
    <p className="ui-hint">AI uses these as the standard other side of each entry. Most are picked for you.</p>
   {accounts.length?<div className="ui-form__grid">
    {keyAccounts.map(k=><label key={k.id} className="ui-field">{k.label}{k.required?'':' (optional)'}
     <select className="ui-select" value={keys[k.id]||''} onChange={e=>setKeys({...keys,[k.id]:e.target.value})}><option value="">Choose</option>{accounts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></label>)}
    <label className="ui-field">Bank name on statements<input className="ui-input" value={bankName} onChange={e=>setBankName(e.target.value)} placeholder="Maybank"/></label>
   </div>:<div className="ui-empty">Upload the chart of accounts first.</div>}
    {accounts.length>0&&<div className="ui-row"><button className="ui-btn ui-btn--dark" disabled={busy} onClick={()=>void saveKeys().then(ok=>{if(ok)setOpen(null)})}>Save</button></div>}
   </div>}
  </div>

  <div className={`ui-card ui-step-card${current==='extras'?' open':''}`}>
   <Head id="extras" n={4} title="Rules and opening balances" sub={`Optional · ${rules.length} rule${rules.length===1?'':'s'}`} ok={rules.length>0}/>
   {current==='extras'&&<div className="ui-step-body">
    <p className="ui-hint">Short rules AI must follow, like "Grab is always 6200 Travel". You can also save one from any Inbox item.</p>
   <div className="ui-filelist">{rules.map((r,i)=><div key={i} className="ui-rule"><span>{r}</span><button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Remove rule" disabled={busy} onClick={()=>setRules(rules.filter((_,j)=>j!==i))}><Trash2 size={14}/></button></div>)}
    {!rules.length&&<div className="ui-empty">No rules yet.</div>}</div>
   <form className="ui-row" onSubmit={e=>{e.preventDefault();if(rule.trim()){void setRules([...rules,rule.trim()]);setRule('')}}}>
    <input className="ui-input ui-grow" value={rule} onChange={e=>setRule(e.target.value)} placeholder="e.g. Petty cash top-ups go to 1050 Petty cash"/>
    <button className="ui-btn ui-btn--soft" disabled={busy||!rule.trim()}><Plus size={15}/>Add rule</button>
   </form>
    <button type="button" className="ui-link" onClick={()=>setAdvanced(v=>!v)}>{advanced?'Hide opening balances':'Add opening balances'}</button>
    {advanced&&<div className="ui-legacy"><OpeningBalances clientId={activeClientId} currency={client?.currency||'MYR'}/></div>}
   </div>}
  </div>
 </div>
}
