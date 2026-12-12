import {createContext,useContext,useMemo,useRef,type ReactNode} from 'react'
import {findDuplicate} from '../lib/duplicates'
import {useBookkeeping} from '../bookkeeping/context'
import {openAmount,major,minor,type Document,type ReviewCase} from '../bookkeeping/engine.mjs'
import {journalProposalIssues} from '../bookkeeping/proposal.mjs'
import type {AuditEvent,GlCode,LedgerRecord,ReviewItem,VendorRule,Client,RecordType,WorkflowId} from '../types'
const labels:Record<string,RecordType>={'sales-invoice':'Sales Invoice','purchase-invoice':'Purchase Invoice','customer-receipt':'Customer Receipt','supplier-payment':'Supplier Payment','expense-receipt':'Receipt','employee-claim':'Employee Claim','employee-reimbursement':'Reimbursement','sales-credit':'Sales Credit','purchase-credit':'Supplier Credit','customer-refund':'Customer Refund','supplier-refund':'Supplier Refund','miscellaneous':'Other Transaction'}
function workflowFor(kind:string,category=''):Exclude<WorkflowId,'reporting'>{
 if(/payroll|salary|epf|socso|eis|pcb/i.test(category))return 'payroll-inputs'
 if(['employee-claim','employee-reimbursement'].includes(kind))return 'claims-petty-cash'
 if(['sales-invoice','customer-receipt','sales-credit','customer-refund'].includes(kind))return 'sales-collections'
 return 'purchase-expenses'
}
/** The questions and answers saved on a card. */
function readThread(v:unknown){try{const t=JSON.parse(String(v||'[]'));return Array.isArray(t)?t.filter(m=>m&&(m.from==='ai'||m.from==='you')&&typeof m.text==='string'):[]}catch{return []}}
/** Ready answers the AI offered for its questions. */
function readList(v:unknown){try{const t=JSON.parse(String(v||'[]'));return Array.isArray(t)?t.filter(x=>typeof x==='string'):[]}catch{return []}}
function sourceMime(evidence:string){return evidence.toLowerCase().endsWith('.pdf')?'application/pdf':/\.(jpg|jpeg)$/i.test(evidence)?'image/jpeg':/\.png$/i.test(evidence)?'image/png':undefined}
export interface JournalCorrection{index:number;reference:string;date:string;currency:string;evidence:string;description:string;lines:{code:string;debit:string;credit:string}[]}
interface Value{clients:Client[];activeClientId:string;setActiveClientId:(id:string)=>void;records:LedgerRecord[];recordDetails:ReviewItem[];reviews:ReviewItem[];audit:AuditEvent[];vendorRules:VendorRule[];glCodes:GlCode[];approveReview:(id:string,signOff?:boolean)=>Promise<void>;rejectReview:(id:string,note?:string)=>Promise<void>;editReview:(id:string,fields:Record<string,string|number>,reviewed?:boolean,journals?:JournalCorrection[],reviewNote?:string)=>Promise<void>;stageCase:(workflow:WorkflowId,result:Record<string,unknown>,source?:{evidence?:string;filename?:string;mimeType?:string;note?:string;replaces?:string;how?:'answer'|'recheck';sourceText?:string;fileHash?:string;thread?:{from:'ai'|'you';text:string}[]})=>Promise<void>;addVendorRule:(rule:Omit<VendorRule,'id'>)=>void;addGlCode:(code:Omit<GlCode,'id'>)=>void}
const Context=createContext<Value|null>(null)
export function AppProvider({children}:{children:ReactNode}){
 const book=useBookkeeping(),{state,activeClientId}=book
 // Latest records, also while a batch of files is still being read.
 const latest=useRef(state);latest.current=state
 const value=useMemo<Value>(()=>{
  const docReview=(d:Document):ReviewItem=>({id:d.id,clientId:activeClientId,workflow:workflowFor(d.kind,d.category),reference:d.reference,party:d.party,amount:d.amount/100,currency:d.currency,date:d.date,confidence:null,queuedAt:state.audit.find(a=>a.id===d.id)?.timestamp||new Date().toISOString(),filename:d.evidence.split('/').pop()||'Evidence reference',evidence:d.evidence,attachmentMimeType:sourceMime(d.evidence),readOnly:d.status!=='pending',fields:{kind:d.kind,reference:d.reference,party:d.party,date:d.date,dueDate:d.dueDate||'',amount:major(d.amount),currency:d.currency,category:d.category,bankAccount:d.bankAccount,evidence:d.evidence,note:d.note},warning:!d.evidence?'Source evidence is required.':undefined})
  // Pending cards are checked against today's books and rules, not a message saved when they arrived.
  const liveIssues=(c:ReviewCase):string[]=>{try{return journalProposalIssues(state,c.actions,c.id,minor)}catch{return c.proposalIssues||[]}}
  const caseReview=(c:ReviewCase):ReviewItem=>{
   const first=c.actions.find(a=>a.type==='document')?.payload||{}
   const fields:Record<string,string|number>={}
   for(const [k,v]of Object.entries({...c.fields,...first}))if(['reference','party','date','dueDate','amount','currency','category','bankAccount','evidence','note','originalId'].includes(k))fields[k]=typeof v==='number'?v:String(v??'')
   return{id:c.id,proposalId:c.id,clientId:activeClientId,workflow:c.workflow==='reporting'?'purchase-expenses':c.workflow,reference:String(first.reference||c.fields.reference||'Review request'),party:String(first.party||c.fields.party||c.fields.vendor||'Bookkeeping case'),amount:Number(first.amount||c.fields.amount||0),currency:String(first.currency||c.fields.currency||'MYR'),date:String(first.date||c.fields.date||c.queuedAt.slice(0,10)),confidence:c.confidence,queuedAt:c.queuedAt,warning:[...c.warnings,...c.missing,...(c.status==='pending'?liveIssues(c):(c.proposalIssues||[]))].join(' '),exception:c.blocked,readOnly:c.status!=='pending',filename:c.filename,evidence:c.evidence,attachmentMimeType:c.mimeType||sourceMime(c.evidence),fields,actions:c.actions,explanation:c.message,missing:c.missing,reviewed:c.reviewed,reviewNote:c.reviewNote||'',userNote:String(c.fields.userNote||''),thread:readThread(c.fields.thread),sourceText:String(c.fields.sourceText||''),options:readList(c.fields.options),updated:c.fields.updated==='answer'||c.fields.updated==='recheck'?c.fields.updated:undefined}
  }
  // A case with no file and no proposed entries is only chat, not something to review.
  const reviewable=(c:ReviewCase)=>Boolean(c.evidence||c.actions.length)
  const reviews=[...state.cases.filter(c=>c.status==='pending'&&reviewable(c)).map(caseReview),...state.documents.filter(d=>d.status==='pending').map(docReview)]
  const recordDetails=[...state.cases.map(caseReview),...state.documents.map(docReview)]
  const records:LedgerRecord[]=state.documents.filter(d=>d.status!=='rejected').map(d=>{
   const open=openAmount(state,d.id),invoice=['sales-invoice','purchase-invoice','employee-claim'].includes(d.kind),payment=['customer-receipt','supplier-payment','employee-reimbursement'].includes(d.kind)
   const status=d.status==='pending'?'Draft':invoice?open===0?'Paid':open<d.amount?'Partial':d.dueDate&&d.dueDate<new Date().toISOString().slice(0,10)?'Overdue':'Pending':payment?open>0?'Unallocated':'Paid':'Approved'
   return{id:d.id,clientId:activeClientId,reference:d.reference,type:labels[d.kind]||'Other Transaction',party:d.party,date:d.date,dueDate:d.dueDate||undefined,amount:(d.direction==='out'?-1:1)*d.amount/100,outstanding:(invoice||payment)?open/100:undefined,currency:d.currency,status,postedBy:d.approvedBy||'Awaiting review',warning:d.note}
  })
  for(const c of state.cases.filter(c=>c.status==='pending')){const d=c.actions.find(a=>a.type==='document')?.payload;if(d)records.push({id:c.id,clientId:activeClientId,reference:String(d.reference||'Pending reference'),type:labels[String(d.kind)]||'Other Transaction',party:String(d.party||'Pending party'),date:String(d.date||c.queuedAt.slice(0,10)),currency:String(d.currency||'MYR'),amount:Number(d.amount||0),status:'Draft',postedBy:'AI proposal',confidence:c.confidence??undefined})}
  const audit:AuditEvent[]=state.audit.slice().reverse().map(a=>({id:a.id,clientId:activeClientId,timestamp:a.timestamp,actor:a.actor,actorType:a.type==='stage-case'?'AI workflow':'Human',action:['approve','approve-case'].includes(a.type)?'Approved':['reject','reject-case'].includes(a.type)?'Rejected':a.type==='stage-case'||a.type==='document'?'Submitted':a.type==='allocate'||a.type==='unallocate'?'Allocated':a.type==='bank-match'?'Matched':a.type==='journal'?'Posted':a.type==='close'?'Period Closed':a.type==='reopen'?'Period Reopened':'Edited',reference:state.documents.find(d=>d.id===a.reference)?.reference||state.cases.find(c=>c.id===a.reference)?.fields.reference?.toString()||a.reference||(a.type==='close'?String(a.payload.date||'Month end'):a.type==='reopen'?'Reopen last close':a.type),original:JSON.stringify(a.payload),final:JSON.stringify({action:a.type}),note:a.type==='approve-case'?'Approved operational records; external posting not connected.':a.type==='close'?`Locked through ${String(a.payload.date||'')} · ${String(a.payload.reason||'')}`:a.type==='reopen'?`Reopened · ${String(a.payload.reason||'')}`:a.type}))
  return {clients:book.clients,activeClientId,setActiveClientId:book.setActiveClientId,records,recordDetails,reviews,audit,vendorRules:[],glCodes:[],
   approveReview:async(id,signOff)=>{await book.act(state.cases.some(c=>c.id===id)?'approve-case':'approve',state.cases.some(c=>c.id===id)?{caseId:id,...(signOff?{reviewed:true,override:true}:{})}:{documentId:id})},
   rejectReview:async(id,note)=>{await book.act(state.cases.some(c=>c.id===id)?'reject-case':'reject',{...(state.cases.some(c=>c.id===id)?{caseId:id}:{documentId:id}),reason:note||'Rejected during review.'})},
   editReview:async(id,fields,reviewed,journals,reviewNote)=>{await book.act(state.cases.some(c=>c.id===id)?'edit-case':'edit',state.cases.some(c=>c.id===id)?{caseId:id,fields,reviewed,...(journals?{journals}:{}),...(reviewNote!==undefined?{reviewNote}:{})}:{documentId:id,...fields})},
   stageCase:async(workflow,result,source={})=>{
    const id=crypto.randomUUID()
    // An answer or a re-read keeps the original file's fingerprint.
    const fileHash=source.fileHash||String(latest.current.cases.find(c=>c.id===source.replaces)?.fields.fileHash||'')
    const duplicate=findDuplicate(latest.current,result,source.replaces||'',fileHash)
    await book.act('stage-case',{workflow,message:String(result.message||''),actions:result.actions||[],fields:{...((result.extracted_fields as object)||{}),...(source.note?{userNote:source.note}:{}),...(source.how?{updated:source.how}:{}),...(source.sourceText?{sourceText:source.sourceText.slice(0,4000)}:{}),...(fileHash?{fileHash}:{}),...(source.thread?.length?{thread:JSON.stringify(source.thread.slice(-12))}:{}),...(Array.isArray(result.answer_options)&&result.answer_options.length?{options:JSON.stringify(result.answer_options)}:{})},warnings:result.warnings||[],missing:result.missing_evidence||[],blocked:Boolean(result.blocked),confidence:typeof result.confidence==='number'?Math.round(result.confidence*100):null,evidence:source.evidence||'',filename:source.filename||'Chat proposal',mimeType:source.mimeType||''},id)
    // The same file, or the same reference, party and amount, already in the books or the Inbox is rejected straight away.
    if(duplicate){try{await book.act('reject-case',{caseId:id,reason:`Duplicate: ${duplicate}.`},undefined,true)}catch{/* stays for a person */}return}
    // Sure, clear proposals approve themselves. Anything guessed, flagged or unsure stays for a person.
    const sure=typeof result.confidence==='number'&&result.confidence>=0.95
    const clean=!result.blocked&&Array.isArray(result.actions)&&result.actions.length>0&&!(result.warnings as unknown[]||[]).length&&!(result.missing_evidence as unknown[]||[]).length
    if(sure&&clean){
     try{
      // The engine's own checks still run: a journal that does not balance or fit the chart stays for review.
      await book.act('approve-case',{caseId:id,auto:true,reviewed:true},undefined,true)
     }catch{/* stays in the Inbox for a person */}
    }
   },
   addVendorRule:rule=>{void book.act('context',{slot:'vendors',content:state.contexts.vendors+`\n- ${rule.pattern}: ${rule.glCode}; ${rule.category}; tax ${rule.taxCode}`}).catch(()=>{})},
   addGlCode:code=>{void book.act('context',{slot:'glCodes',content:state.contexts.glCodes+`\n- ${code.code}: ${code.name} (${code.type})`}).catch(()=>{})}
  }
 },[state,activeClientId,book.clients,book.busy])
 return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useApp(){const v=useContext(Context);if(!v)throw Error('AppProvider is required');return v}
