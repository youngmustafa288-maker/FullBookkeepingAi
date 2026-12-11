import {useEffect,useMemo,useRef,useState} from 'react'
import {Check,ChevronDown,Maximize2,Plus,Trash2,Upload,UploadCloud,X} from 'lucide-react'
import {useApp} from '../context/AppContext'
import {useBookkeeping} from '../bookkeeping/context'
import {parseChart} from '../bookkeeping/ledger.mjs'
import {OpeningUpload} from '../components/OpeningUpload'
import {AiMark} from '../components/AiButton'
import {ListViewer} from '../components/ListViewer'
import {MAX_RULES,readRules,readSection,readSetting,softwareName,softwares,writeRules,writeSection,writeSetting} from '../lib/clientSettings'
import {partyList} from '../lib/exporters'
import {exportGuides} from '../lib/exportGuides'
import {setupKindFromName,takeSetupFiles,takeSetupSection} from '../lib/setupFiles'
import {RuleSuggestions} from '../components/RuleSuggestions'
import {bankLabel,glTable,glType,guessColumns,keyAccounts,keyAccountsBody,listKinds,partyTable,pickKeyAccounts,readGrid,readKeyAccounts,rowsFrom,taxTable,type ListKind} from '../lib/listImport'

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
 const {state,act,busy,error:bookError,renameClient}=useBookkeeping()
 const client=clients.find(c=>c.id===activeClientId)
 const ctx=state.contexts
 const software=readSetting(ctx.profile,'accounting_software')
 const fileRef=useRef<HTMLInputElement>(null),uploadKind=useRef<ListKind>('gl')
 const [draft,setDraft]=useState<Draft|null>(null),[problem,setProblem]=useState(''),[saved,setSaved]=useState('')
 const [company,setCompany]=useState<Record<string,string>>(()=>Object.fromEntries(companyFields.map(f=>[f.key,readSetting(ctx.profile,f.key)||(f.key==='company'?client?.name||'':f.key==='sst_registered'?(client?.taxRegime==='SST'?'yes':'no'):f.options?.[0]||'')])))
 const [keys,setKeys]=useState<Record<string,string>>(()=>{
  const found=readKeyAccounts(ctx.glCodes)
  try{const {picks}=pickKeyAccounts([...parseChart(ctx.glCodes).values()].filter(a=>a.active));for(const [id,code] of Object.entries(picks))if(!found[id])found[id]=code}catch{/* no chart yet */}
  return found
 })
 const [bankName,setBankName]=useState(()=>Object.keys(state.controlAccounts?.banks||{})[0]||[...new Set(state.bankRows.map(r=>r.account))][0]||'Main bank')
 const [rule,setRule]=useState(''),[advanced,setAdvanced]=useState(false),[howTo,setHowTo]=useState<ListKind|null>(null),[open,setOpen]=useState<string|null>(()=>takeSetupSection()),[viewing,setViewing]=useState<ListKind|null>(null),[viewingDraft,setViewingDraft]=useState(false),[dropTarget,setDropTarget]=useState<ListKind|null>(null),[showCols,setShowCols]=useState(false),[openingFile,setOpeningFile]=useState<File|null>(null),[openingOver,setOpeningOver]=useState(false)
 const openingInput=useRef<HTMLInputElement>(null)
 const openingJournal=state.journals.find(j=>j.kind==='opening'&&j.currency===(client?.currency||'MYR')),[more,setMore]=useState(false),[pickedSw,setPickedSw]=useState(software)
 const [done,setDone]=useState<Record<string,boolean>>(()=>{try{return JSON.parse(localStorage.getItem(`bookai-setup:${activeClientId}`)||'{}')}catch{return {}}})

 const accounts=useMemo(()=>{try{return [...parseChart(ctx.glCodes).values()].filter(a=>a.active)}catch{return []}},[ctx.glCodes])
 useEffect(()=>{if(bankName!=='Main bank'||!keys.bank)return;const n=accounts.find(a=>a.code===keys.bank)?.name;if(n)setBankName(bankLabel(n))},[keys.bank,accounts])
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

 // Clients saved before names were kept in step: bring the client list in line with Client setup once.
 const savedName=readSetting(ctx.profile,'company').trim()
 useEffect(()=>{if(savedName&&client&&client.name!==savedName)void renameClient(activeClientId,savedName).catch(()=>{})},[savedName,client?.name,activeClientId])
 const saveCompany=(sw=software)=>run(async()=>{
  let text=ctx.profile.trim()?ctx.profile:`# ${company.company||client?.name||'Company'}\n`
  for(const f of companyFields)if(company[f.key])text=writeSetting(text,f.key,company[f.key])
  if(sw)text=writeSetting(text,'accounting_software',sw)
  // One company name everywhere: the profile's heading, the client list and what AI checks documents against.
  const name=(company.company||'').trim().replace(/\s+/g,' ')
  if(name)text=/^#\s.*$/m.test(text)?text.replace(/^#\s.*$/m,`# ${name}`):`# ${name}\n${text}`
  await act('context',{slot:'profile',content:text})
  if(name&&client&&client.name!==name)await renameClient(activeClientId,name)
 },'Saved. AI will use this for every document.')

 const pickFile=(kind:ListKind)=>{uploadKind.current=kind;setHowTo(null);fileRef.current?.click()}
 const load=(file?:File,kind?:ListKind)=>run(async()=>{if(!file)return;const grid=await readGrid(file);if(grid.length<2)throw Error(`${file.name} has no rows.`);const cols=guessColumns(grid)
  const picked=kind||uploadKind.current
  setDraft({kind:picked,file:file.name,grid,cols});setShowCols(false);setOpen(null);setHowTo(null)})
 useEffect(()=>{
  if(!open)return
  const down=(e:MouseEvent)=>{const t=e.target as HTMLElement;if(t.closest('.ui-overlay')||t.closest(`[data-item="${open}"]`))return;setOpen(null)}
  document.addEventListener('mousedown',down);return()=>document.removeEventListener('mousedown',down)
 },[open])
 // Files dropped on this page (or routed here from the Inbox) are loaded one by one.
 const [queue,setQueue]=useState<File[]>([]),reading=useRef(false)
 useEffect(()=>{const take=()=>{const files=takeSetupFiles();if(files.length)setQueue(q=>[...q,...files])};take();window.addEventListener('bookai:setup-files',take);return()=>window.removeEventListener('bookai:setup-files',take)},[])
 useEffect(()=>{
  if(draft||!queue.length||reading.current)return
  reading.current=true
  const [file,...rest]=queue;setQueue(rest)
  const guess=setupKindFromName(file.name)
  if(guess==='opening'){reading.current=false;setOpeningFile(file);setOpen('opening');setQueue(q=>[...q]);return}
  void readGrid(file).then(grid=>{
   const head=(grid[guessColumns(grid).headerAt]||[]).join(' ').toLowerCase()
   const kind:ListKind=guess||(/type|class|category/.test(head)?'gl':/rate|%/.test(head)?'tax':counts.gl===0?'gl':counts.suppliers===0?'suppliers':'customers')
   return load(file,kind)
  }).catch(e=>setProblem(e instanceof Error?e.message:'Could not read that file.')).finally(()=>{reading.current=false;setQueue(q=>[...q])})
 },[queue,draft])
 const draftRows=draft?rowsFrom(draft.grid,draft.cols):[]
 type ListRow={code:string;name:string;type:string;rate:string}
 /** Writes a list into the client's setup. Used by upload preview and by the editable list view. */
 const saveList=async(kind:ListKind,rows:ListRow[],source:string)=>{
  if(!rows.length)throw Error('No rows with both a code and a name.')
  if(kind==='gl'){
   let text=ctx.glCodes.trim()?ctx.glCodes:`# Chart of accounts\n\nSoftware: ${softwareName(software)}\nSource: ${source}`
   text=writeSection(text.split(/\r?\n/).filter(l=>!/^\s*\|/.test(l)).join('\n'),'Full list',glTable(rows))
   // Pick key accounts from the new chart. Keep an earlier choice only if that code is still in the chart.
   const {picks,asks}=pickKeyAccounts(rows)
   const detected:Record<string,string>={...picks}
   for(const k of keyAccounts)if(!detected[k.id]&&keys[k.id]&&rows.some(r=>r.code===keys[k.id]))detected[k.id]=keys[k.id]
   setKeys(detected)
   await act('context',{slot:'glCodes',content:writeSection(text,'Key accounts',keyAccountsBody(detected))})
   await saveControls(detected,rows.find(r=>r.code===detected.bank)?.name)
   if(asks.some(q=>!detected[q.id]))setTimeout(()=>setOpen('keys'),0)
  }else if(kind==='tax')await act('context',{slot:'policies',content:writeSection(ctx.policies,'Tax codes',taxTable(rows))})
  else await act('context',{slot:'vendors',content:writeSection(ctx.vendors,kind==='suppliers'?'Suppliers':'Customers',partyTable(rows))})
 }
 const saveDraft=()=>run(async()=>{if(!draft)return;await saveList(draft.kind,draftRows,draft.file);setDraft(null)},`Saved ${draftRows.length} rows.`)
 const saveViewed=(kind:ListKind)=>(rows:Record<string,string>[])=>run(()=>saveList(kind,rows.map(r=>({code:r.Code,name:r.Name||r.Description||'',type:r.Type||'',rate:r.Rate||''})),'edited in BookAI'),'List saved.')

 /** Links debtors, creditors and the main bank for bank recon and month-end checks. */
 async function saveControls(map:Record<string,string>,bankAccountName?:string){
  if(map.debtors&&state.controlAccounts?.customer!==map.debtors)await act('control-map',{role:'customer',code:map.debtors})
  if(map.creditors&&state.controlAccounts?.supplier!==map.creditors)await act('control-map',{role:'supplier',code:map.creditors})
  const label=(bankName!=='Main bank'?bankName:bankAccountName?bankLabel(bankAccountName):'').trim()
  if(map.bank&&label&&state.controlAccounts?.banks?.[label]!==map.bank){if(label!==bankName)setBankName(label);await act('control-map',{role:'bank',account:label,code:map.bank})}
 }
 const saveKeys=(map=keys,msg='Key accounts saved.')=>run(async()=>{
  const missing=keyAccounts.filter(k=>k.required&&!map[k.id])
  if(missing.length)throw Error(`Pick: ${missing.map(k=>k.label).join(', ')}.`)
  await act('context',{slot:'glCodes',content:writeSection(ctx.glCodes,'Key accounts',keyAccountsBody(map))})
  await saveControls(map,accounts.find(a=>a.code===map.bank)?.name)
 },msg)
 /** Answering a question: save as soon as nothing required is left. */
 const answer=(id:string,code:string)=>{const next={...keys,[id]:code};setKeys(next);if(keyAccounts.every(k=>!k.required||next[k.id]))void saveKeys(next).then(ok=>{if(ok)setOpen(null)})}
 const setRules=(next:string[])=>run(()=>act('context',{slot:'policies',content:writeRules(ctx.policies,next)}))

 const keysDone=steps[3].ok
 const keySummary=keyAccounts.filter(k=>keys[k.id]).map(k=>`${k.label} ${keys[k.id]}`)
 const keyAsks=useMemo(()=>pickKeyAccounts(accounts).asks.filter(q=>!keys[q.id]),[accounts,keys])
 const [editKeys,setEditKeys]=useState(false)
 // Charts saved before auto-pick: save the sure picks once, so only real choices are left.
 const autoSaved=useRef('')
 useEffect(()=>{
  if(!accounts.length||busy||readSection(ctx.glCodes,'Key accounts')||autoSaved.current===activeClientId)return
  autoSaved.current=activeClientId
  if(keyAccounts.every(k=>!k.required||keys[k.id]))void saveKeys(keys,'Key accounts picked from the chart.')
 },[accounts.length,activeClientId,busy])
 const toggle=(id:string)=>setOpen(open===id?null:id)
 // Opened from a link (e.g. "All rules" in the Inbox): bring that row into view.
 useEffect(()=>{if(open)setTimeout(()=>document.querySelector(`[data-item="${open}"]`)?.scrollIntoView({behavior:'smooth',block:'center'}),120)},[])
 const listRows=(kind:ListKind):{columns:string[];rows:Record<string,string>[]}=>{
  if(kind==='gl')return {columns:['Code','Name','Type'],rows:accounts.map(a=>({Code:a.code,Name:a.name,Type:a.type}))}
  if(kind==='tax'){const rows=readSection(ctx.policies,'Tax codes').split(/\r?\n/).filter(l=>/^\|/.test(l)&&!/^\|\s*-|\|\s*Code\s*\|/.test(l)).map(l=>l.split('|').map(x=>x.trim()).filter(Boolean)).map(c=>({Code:c[0]||'',Description:c[1]||'',Rate:c[2]||''}));return {columns:['Code','Description','Rate'],rows}}
  return {columns:['Code','Name'],rows:[...partyList(ctx.vendors,kind==='suppliers'?'Suppliers':'Customers').entries()].map(([name,code])=>({Code:code,Name:ctx.vendors.match(new RegExp(`\\|\\s*${code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s*\\|\\s*([^|]+)\\|`))?.[1].trim()||name}))}
 }
 const Row=({id,done,optional,title,sub,children}:{id:string;done:boolean;optional?:boolean;title:string;sub:string;children?:React.ReactNode})=><div data-item={id} className={`ui-check-item${done?' done':''}${open===id?' open':''}`}>
  <span className="ui-check-item__tick">{done?<Check size={13}/>:null}</span>
  <span className="ui-step-text"><strong>{title}{optional&&<em> optional</em>}</strong><small>{sub}</small></span>
  <span className="ui-row ui-check-item__actions">{children}</span>
 </div>
 const dropOn=(kind:ListKind)=>({
  onDragOver:(e:React.DragEvent)=>{if(!Array.from(e.dataTransfer.types).includes('Files'))return;e.preventDefault();e.dataTransfer.dropEffect='copy';if(dropTarget!==kind)setDropTarget(kind)},
  onDragLeave:(e:React.DragEvent)=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDropTarget(t=>t===kind?null:t)},
  onDrop:(e:React.DragEvent)=>{e.preventDefault();setDropTarget(null);const f=e.dataTransfer.files?.[0];if(f)void load(f,kind)},
 })
 const listItem=(k:typeof listKinds[number])=><div key={k.id} className={`ui-dropzone${dropTarget===k.id?' over':''}`} data-drop-label={`Drop ${k.label.toLowerCase()} here`} {...dropOn(k.id)}>
  <Row id={k.id} done={counts[k.id]>0} optional={k.id==='tax'} title={k.label} sub={counts[k.id]?`${counts[k.id]} loaded`:`Not uploaded yet · ${k.how.replace('Optional · ','')}`}>
   <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setViewing(k.id)}>{counts[k.id]>0?'View / edit':'Type in'}</button>
   <button className={`ui-btn ui-btn--ghost ui-btn--sm${howTo===k.id?' is-on':''}`} onClick={()=>setHowTo(howTo===k.id?null:k.id)}>How?</button>
   <button className={`ui-dropbtn${counts[k.id]?' done':''}`} disabled={busy} onClick={()=>pickFile(k.id)} title="Drag a file here or click to browse"><UploadCloud size={15}/><span>{counts[k.id]?'Replace':'Drop file'}<small>or browse</small></span></button>
  </Row>
  {howTo===k.id&&<div className="ui-check-item__body">
   <div className="ui-howto">
    <strong>How to get the {listKinds.find(k=>k.id===howTo)?.label.toLowerCase()} from {software?softwareName(software):'your accounting system'}</strong>
    {!software&&<p className="ui-hint">Pick the accounting software above to see exact steps.</p>}
    <ol>{(exportGuides[software||'generic-journal']?.steps[howTo]||exportGuides['generic-journal'].steps[howTo]||[]).map(step=><li key={step}>{step}</li>)}</ol>
    {exportGuides[software]?.tip&&<p className="ui-hint">{exportGuides[software].tip}</p>}
    <div className="ui-row"><button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy} onClick={()=>pickFile(howTo)}><Upload size={14}/>Upload the file</button><span className="ui-hint">Menu names can differ a little between versions.</span></div>
   </div>
  </div>}
  {draft?.kind===k.id&&<div className="ui-check-item__body">
   {draft&&<div className="ui-preview-list">
    <div className="ui-spread"><span className="ui-row"><strong>{draft.file}</strong>{queue.length>0&&<span className="ui-hint">+{queue.length} more after this</span>}</span><span className="ui-row" style={{gap:2}}><button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Enlarge" title="Enlarge" onClick={()=>setViewingDraft(true)}><Maximize2 size={15}/></button><button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Cancel" onClick={()=>setDraft(null)}><X size={15}/></button></span></div>
    {showCols?<div className="ui-form__grid">
     {(['code','name',...(draft.kind==='gl'?['type']:draft.kind==='tax'?['rate']:[])] as const).map(c=><label key={c} className="ui-field">{c==='code'?'Code column':c==='name'?'Name column':c==='type'?'Type column':'Rate column'}
      <select className="ui-select" value={draft.cols[c as 'code']} onChange={e=>setDraft({...draft,cols:{...draft.cols,[c]:Number(e.target.value)}})}>
       {c!=='code'&&c!=='name'&&<option value={-1}>None</option>}{(draft.grid[draft.cols.headerAt]||[]).map((h,i)=><option key={i} value={i}>{h||`Column ${i+1}`}</option>)}
      </select></label>)}
    </div>:null}
    <div className="ui-scroll"><table className="ui-table"><thead><tr><th>Code</th><th>Name</th>{draft.kind==='gl'&&<th>Type</th>}{draft.kind==='tax'&&<th>Rate</th>}</tr></thead>
     <tbody>{draftRows.slice(0,6).map((r,i)=><tr key={i}><td className="ui-mono">{r.code}</td><td>{r.name}</td>{draft.kind==='gl'&&<td>{glType(r.type,r.name)}</td>}{draft.kind==='tax'&&<td>{r.rate}</td>}</tr>)}</tbody></table></div>
    <div className="ui-row"><button className="ui-btn ui-btn--primary" disabled={busy||!draftRows.length} onClick={saveDraft}>Save {draftRows.length} rows</button><span className="ui-hint">This replaces the current {listKinds.find(k=>k.id===draft.kind)?.label.toLowerCase()}.</span></div>
   </div>}
  </div>}
 </div>
 const viewingList=viewing?listRows(viewing):null
 return <div className="ui-section">
  <div className="ui-head">
   <div><p className="ui-kicker">{client?.name}</p><h1 className="ui-h1">Client setup</h1></div>
   <div className={`ui-ready${ready?' on':''}`}><span className="ui-ai-mark"><AiMark/></span>{ready?'AI is ready for this client':`${steps.filter(s=>s.ok).length} of ${steps.length} done`}</div>
  </div>
  {problem&&problem!==bookError&&<div className="ui-alert">{problem}</div>}
  {saved&&<div className="ui-alert ui-alert--info">{saved}</div>}

  <div className="ui-card ui-checklist-card">
   <p className="ui-hint">Tick these off once per client. Drag each file from your computer onto its row. AI reads all of it before it touches a document.</p>

   <Row id="company" done={steps[0].ok} title="Company and software" sub={steps[0].ok?`${company.company} · ${softwareName(software)} · SST ${company.sst_registered==='yes'?'registered':'not registered'}`:'Name, accounting software and SST'}>
    <button className={`ui-btn ${steps[0].ok?'ui-btn--ghost':'ui-btn--dark'} ui-btn--sm`} onClick={()=>toggle('company')}>{steps[0].ok?'Edit':'Fill in'}</button>
   </Row>
   {open==='company'&&<div data-item="company" className="ui-check-item__body">
    <div className="ui-chips ui-chips--wrap">{softwares.map(sw=><button key={sw.id} className={pickedSw===sw.id?'active':''} onClick={()=>setPickedSw(sw.id)}>{sw.name}</button>)}</div>
    <div className="ui-form__grid">
     <label className="ui-field">Company name<input className="ui-input" value={company.company} onChange={e=>setCompany({...company,company:e.target.value})}/></label>
     <label className="ui-field">SST registered<select className="ui-select" value={company.sst_registered} onChange={e=>setCompany({...company,sst_registered:e.target.value})}><option value="no">No</option><option value="yes">Yes</option></select></label>
     <label className="ui-field">Accounting basis<select className="ui-select" value={company.basis} onChange={e=>setCompany({...company,basis:e.target.value})}><option value="accrual">Accrual (most companies)</option><option value="cash">Cash</option></select></label>
     <label className="ui-field">Financial year end<input className="ui-input" value={company.financial_year_end} placeholder="31 December" onChange={e=>setCompany({...company,financial_year_end:e.target.value})}/></label>
    </div>
    <div className="ui-row"><button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy||!pickedSw||!company.company} onClick={()=>void saveCompany(pickedSw).then(ok=>{if(ok)setOpen(null)})}>Save</button>{!pickedSw&&<span className="ui-hint">Pick the software first.</span>}</div>
   </div>}

   {listKinds.filter(k=>k.id!=='tax').map(listItem)}

   <Row id="keys" done={keysDone} title="Key accounts" sub={!accounts.length?'Upload the chart of accounts first':keysDone?'Picked from your chart · '+keySummary.slice(0,3).join(' · ')+(keySummary.length>3?' …':''):keyAsks.length?`${keyAsks[0].question}${keyAsks.length>1?` (+${keyAsks.length-1} more)`:''}`:'Picking from your chart…'}>
    {accounts.length>0&&<button className={`ui-btn ${keysDone?'ui-btn--ghost':'ui-btn--dark'} ui-btn--sm`} onClick={()=>{setEditKeys(keysDone);toggle('keys')}}>{keysDone?'Edit':keyAsks.length?'Answer':'Check'}</button>}
   </Row>
   {open==='keys'&&<div data-item="keys" className="ui-check-item__body">
   {accounts.length&&keyAsks.length&&!editKeys?<div className="ui-filelist">
    {keyAsks.map(q=><div key={q.id} className="ui-field">{q.question}
     <div className="ui-chips ui-chips--wrap">{q.options.slice(0,12).map(o=><button key={o.code} disabled={busy} className={keys[q.id]===o.code?'active':''} onClick={()=>answer(q.id,o.code)}>{o.code} · {o.name}</button>)}</div>
     {q.options.length>12&&<select className="ui-select" value={keys[q.id]||''} onChange={e=>e.target.value&&answer(q.id,e.target.value)}><option value="">More accounts…</option>{q.options.slice(12).map(o=><option key={o.code} value={o.code}>{o.code} · {o.name}</option>)}</select>}
    </div>)}
    <div className="ui-row"><button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>setEditKeys(true)}>See all key accounts</button></div>
   </div>:accounts.length?<div className="ui-form__grid">
    {keyAccounts.map(k=><label key={k.id} className="ui-field">{k.label}{k.required?'':' (optional)'}
     <select className="ui-select" value={keys[k.id]||''} onChange={e=>setKeys({...keys,[k.id]:e.target.value})}><option value="">Choose</option>{accounts.map(a=><option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select></label>)}
    <label className="ui-field">Bank name (as on your statements)<input className="ui-input" value={bankName} onChange={e=>setBankName(e.target.value)} placeholder="Maybank"/><small className="ui-hint">Links uploaded statements to the main bank account.</small></label>
   </div>:<div className="ui-empty">Upload the chart of accounts first.</div>}
    {(editKeys||!keyAsks.length)&&<div className="ui-row"><button className="ui-btn ui-btn--dark ui-btn--sm" disabled={busy} onClick={()=>void saveKeys().then(ok=>{if(ok)setOpen(null)})}>Save</button></div>}
   </div>}

   {listKinds.filter(k=>k.id==='tax').map(listItem)}

   <Row id="rules" done={rules.length>0} optional title="Rules for AI" sub={(state.ruleSuggestions?.length?`${state.ruleSuggestions.length} suggested by AI · `:'')+(rules.length?`${rules.length} rule${rules.length===1?'':'s'} · e.g. "${rules[0]}"`:'Like "Grab is always 6200 Travel"')}>
    <button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>toggle('rules')}>{rules.length?'Edit':'Add'}</button>
   </Row>
   {open==='rules'&&<div data-item="rules" className="ui-check-item__body">
   <RuleSuggestions/>
   <div className="ui-filelist">{rules.map((r,i)=><div key={i} className="ui-rule"><span>{r}</span><button className="ui-btn ui-btn--ghost ui-btn--sm" aria-label="Remove rule" disabled={busy} onClick={()=>setRules(rules.filter((_,j)=>j!==i))}><Trash2 size={14}/></button></div>)}
    {!rules.length&&<div className="ui-empty">No rules yet.</div>}</div>
   {rules.length>=MAX_RULES&&<p className="ui-hint">{MAX_RULES} rules is the limit. Remove one to add another.</p>}
   <form className="ui-row" onSubmit={e=>{e.preventDefault();if(rule.trim()&&rules.length<MAX_RULES){void setRules([...rules,rule.trim()]);setRule('')}}}>
    <input className="ui-input ui-grow" value={rule} onChange={e=>setRule(e.target.value)} placeholder="e.g. Petty cash top-ups go to 1050 Petty cash"/>
    <button className="ui-btn ui-btn--soft" disabled={busy||!rule.trim()||rules.length>=MAX_RULES}><Plus size={15}/>Add rule</button>
   </form>
   </div>}

   <div data-item="opening" className={`ui-dropzone${openingOver?' over':''}`} data-drop-label="Drop opening balances here"
    onDragOver={e=>{if(!Array.from(e.dataTransfer.types).includes('Files'))return;e.preventDefault();setOpeningOver(true)}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOpeningOver(false)}}
    onDrop={e=>{e.preventDefault();setOpeningOver(false);const f=e.dataTransfer.files?.[0];if(f){setOpeningFile(f);setOpen('opening')}}}>
    <Row id="opening" done={Boolean(openingJournal)} optional title="Opening balances" sub={openingJournal?`Saved as of ${openingJournal.date} · ${openingJournal.lines.length} accounts`:'Balances on the day you start using BookAI'}>
     {!openingJournal&&<button className="ui-dropbtn" disabled={busy} onClick={()=>openingInput.current?.click()} title="Drag a file here or click to browse"><UploadCloud size={15}/><span>Drop file<small>or browse</small></span></button>}
     {openingJournal&&<button className="ui-btn ui-btn--ghost ui-btn--sm" onClick={()=>toggle('opening')}>View</button>}
    </Row>
    <input ref={openingInput} type="file" hidden accept=".csv,.xlsx" onChange={e=>{const f=e.target.files?.[0];if(f){setOpeningFile(f);setOpen('opening')}e.target.value=''}}/>
    {open==='opening'&&<div className="ui-check-item__body"><OpeningUpload file={openingFile} currency={client?.currency||'MYR'} clientId={activeClientId} onDone={m=>{setSaved(m);setOpeningFile(null);setOpen(null)}}/></div>}
   </div>

   <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.txt" onChange={e=>{void load(e.target.files?.[0]);e.target.value=''}}/>
  </div>
  {viewingDraft&&draft&&<ListViewer title={`${listKinds.find(k=>k.id===draft.kind)?.label} · not saved yet`}
   columns={draft.kind==='gl'?['Code','Name','Type']:draft.kind==='tax'?['Code','Description','Rate']:['Code','Name']}
   rows={draftRows.map((r):Record<string,string>=>draft.kind==='gl'?{Code:r.code,Name:r.name,Type:glType(r.type,r.name)}:draft.kind==='tax'?{Code:r.code,Description:r.name,Rate:r.rate}:{Code:r.code,Name:r.name})}
   fileName={draft.file.replace(/\.[^.]+$/,'')} onClose={()=>setViewingDraft(false)}/>}
  {viewing&&viewingList&&<ListViewer title={listKinds.find(k=>k.id===viewing)?.label||'List'} columns={viewingList.columns} rows={viewingList.rows} onSave={saveViewed(viewing)} choices={viewing==='gl'?{Type:['Asset','Liability','Equity','Revenue','Expense']}:undefined} fileName={`${(client?.name||'client').replace(/[^\w-]+/g,'-')}_${viewing}`} onClose={()=>setViewing(null)}/>}
 </div>
}
