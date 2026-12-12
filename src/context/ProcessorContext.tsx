import {createContext,useContext,useRef,useState,type ReactNode} from 'react'
import {useApp} from './AppContext'
import {runOCR,processDocument,fileToBase64} from '../lib/api'
import {readyForUpload} from '../lib/shrinkImage'
import {evidenceUrl} from '../lib/evidence'
import {workflowFromResult} from '../lib/docTypes'

/** One upload + AI conversation shared by the Inbox, Bank recon, Month-end and the floating AI button. */
export interface ChatMessage{role:'user'|'assistant';content:string}
export interface FailedFile{name:string;reason:string;at:string}
/** One file in the current upload batch, for the live sorting view. */
export interface BatchFile{name:string;status:'queued'|'reading'|'checking'|'done'|'needs'|'failed'|'stopped';kind?:string;detail?:string;month?:string}
export interface Batch{id:number;files:BatchFile[];done:boolean;stopping?:boolean;stopped?:boolean}
interface Value{
 messages:ChatMessage[];processing:boolean;stage:string;progress:number;failed:FailedFile[];lastModel:string
 upload:(files:FileList|File[],task?:string,note?:string)=>Promise<void>
 recheck:(items:{id:string;evidence?:string;filename:string;mimeType?:string}[])=>Promise<void>
 send:(text:string,task?:string,extra?:unknown)=>Promise<Record<string,unknown>|undefined>
 clearFailed:()=>void
 batch:Batch|null;clearBatch:()=>void;stop:()=>void
}
const Context=createContext<Value|null>(null)
export const acceptedFiles='.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.csv,.xlsx,.txt'
export function mimeFor(file:File){const ext=file.name.toLowerCase().split('.').pop();return ({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',csv:'text/csv',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',txt:'text/plain'}[ext||'']||file.type||'application/octet-stream')}

export function ProcessorProvider({children}:{children:ReactNode}){
 const {activeClientId,stageCase,rejectReview}=useApp()
 const [messages,setMessages]=useState<ChatMessage[]>([]),[processing,setProcessing]=useState(false),[stage,setStage]=useState(''),[progress,setProgress]=useState(0),[failed,setFailed]=useState<FailedFile[]>([]),[lastModel,setLastModel]=useState(''),[batch,setBatch]=useState<Batch|null>(null)
 const stopRef=useRef(false),busy=useRef(false),history=useRef<ChatMessage[]>([]),sources=useRef<{filename:string;data:unknown;evidence:string}[]>([])
 const push=(m:ChatMessage)=>{history.current=[...history.current,m].slice(-40);setMessages(history.current)}
 const ask=async(task:string,input:unknown,source?:{evidence:string;filename:string;mimeType:string;note?:string;sourceText?:string;fileHash?:string;thread?:{from:'ai'|'you';text:string}[]},withHistory=true,replaces='',toChat=false)=>{
  // Uploaded files are read on their own: earlier chat is not sent, so each file costs the same.
  const response=await processDocument({task,companyId:activeClientId,ocrData:input,conversation:withHistory?history.current.slice(-20):[]})
  setLastModel(response.model_used||'')
  const result=response.result
  if(!result||typeof result.message!=='string')throw Error('The AI returned an incomplete answer. Nothing was saved.')
  if(toChat)push({role:'assistant',content:result.message})
  const hasActions=Array.isArray(result.actions)&&result.actions.length>0
  const hasWork=hasActions||(Array.isArray(result.missing_evidence)&&result.missing_evidence.length>0)||result.blocked
  // Only a real document (or real proposed entries) becomes a review card. A chat reply with nothing to review stays in the chat.
  if(hasWork&&(source?.evidence||hasActions)){
   await stageCase(workflowFromResult(result),{...result,confidence:response.confidence},{...(source||{}),replaces,how:replaces?((input as {answer?:string})?.answer?'answer':'recheck'):undefined})
   if(replaces)await rejectReview(replaces,'Replaced after your answer.').catch(()=>{})
  }
  // Read again (or answered) and nothing to post now, e.g. a purchase order kept as proof: close the old card with the AI's reason.
  else if(replaces)await rejectReview(replaces,`No entry needed: ${String(result.message).split('\n')[0].slice(0,160)}`).catch(()=>{})
  return result as Record<string,unknown>
 }
 /** Reads one file (OCR, then AI) and makes its card. Used by uploads and by "Check again" on a single card. */
 const readFile=async(file:File,task:string,note:string,replaces:string,onChecking?:()=>void)=>{
  const ready=await readyForUpload(file)
  const mime=mimeFor(ready),fileHash=await hashFile(file),extracted=await runOCR(await fileToBase64(ready),mime,activeClientId,ready.name)
  sources.current=[...sources.current,{filename:file.name,data:extracted.data,evidence:extracted.evidence}].slice(-3)
  onChecking?.()
  return await ask(task,{filename:file.name,extracted:extracted.data,evidence:extracted.evidence,...(note?{user_note:note}:{})},{filename:file.name,evidence:extracted.evidence,mimeType:mime,note,sourceText:String((extracted.data as {rawText?:unknown})?.rawText||'').slice(0,4000),fileHash},false,replaces)
 }
 const upload=async(input:FileList|File[],task='auto',note='',replaceIds:string[]=[])=>{
  note=note.trim().slice(0,1000)
  if(busy.current)return
  const files=Array.from(input).slice(0,50)
  busy.current=true;setProcessing(true);setProgress(0)
  const mark=(i:number,patch:Partial<BatchFile>)=>setBatch(b=>b&&{...b,files:b.files.map((f,j)=>j===i?{...f,...patch}:f)})
  stopRef.current=false
  setBatch({id:Date.now(),done:false,files:files.map(f=>({name:f.name,status:'queued'}))})
  // How many files AI reads at the same time grows with the batch. Bank statements stay one by one so matching sees earlier lines.
  const lanes=task==='bank-reconciliation'?1:Math.min(files.length,files.length<=3?files.length:files.length<=10?3:5)
  let next=0,finished=0
  const one=async(i:number)=>{
   const file=files[i],fail=(reason:string)=>{mark(i,{status:'failed',detail:reason});setFailed(old=>[{name:file.name,reason,at:new Date().toISOString()},...old].slice(0,50))}
   if(!new RegExp(`\\.(${acceptedFiles.replace(/\./g,'').split(',').join('|')})$`,'i').test(file.name)){fail('Use PDF, JPG, PNG, WebP, HEIC, CSV, XLSX or text.');return}
   try{
    setStage(lanes>1?`Reading ${lanes} files at a time`:`Reading ${file.name}`);mark(i,{status:'reading'})
    const result=await readFile(file,task,note,replaceIds[i]||'',()=>{if(lanes===1)setStage(`Checking ${file.name}`);mark(i,{status:'checking'})})
    mark(i,describe(result))
   }catch(e){fail(e instanceof Error?e.message:'Could not read this file.')}
  }
  const lane=async()=>{
   while(next<files.length){
    if(stopRef.current)return
    const i=next++
    await one(i)
    finished++;setProgress(Math.round(finished/files.length*100))
   }
  }
  try{
   await Promise.all(Array.from({length:Math.max(1,lanes)},lane))
   if(stopRef.current&&next<files.length){const from=next;setBatch(b=>b&&{...b,stopped:true,files:b.files.map((f,j)=>j>=from?{...f,status:'stopped',detail:'Not processed'}:f)})}
  }finally{busy.current=false;setProcessing(false);setStage('');setProgress(100);setBatch(b=>b&&{...b,done:true,stopping:false})}
 }
 /** Reads cards again from their original files, e.g. after Client setup changed. Each file is its own AI call. */
 const recheck=async(items:{id:string;evidence?:string;filename:string;mimeType?:string}[])=>{
  // One card: read it on its own, so other cards and uploads keep working at the same time.
  if(items.length===1){
   const item=items[0],url=await evidenceUrl(item.evidence,600)
   if(!url)throw Error('The original file for this card could not be opened. Upload it again.')
   const blob=await (await fetch(url)).blob()
   await readFile(new File([blob],item.filename||'document.pdf',{type:item.mimeType||blob.type}),'auto','',item.id)
   return
  }
  if(busy.current)throw Error('AI is reading other files. Try again when it finishes.')
  const files:File[]=[],ids:string[]=[]
  for(const item of items.slice(0,50)){
   try{
    const url=await evidenceUrl(item.evidence,600);if(!url)continue
    const blob=await (await fetch(url)).blob()
    files.push(new File([blob],item.filename||'document.pdf',{type:item.mimeType||blob.type}));ids.push(item.id)
   }catch{/* file not reachable: the card stays as it is */}
  }
  if(!files.length)throw Error('The original files for these cards could not be opened. Upload them again.')
  await upload(files,'auto','',ids)
 }
 const send=async(text:string,task='auto',extra?:unknown)=>{
  if(!text.trim())return undefined
  const answering=(extra as {answering_case?:{id:string;evidence?:string;filename?:string;mimeType?:string;userNote?:string;sourceText?:string;thread?:{from:'ai'|'you';text:string}[]}}|undefined)?.answering_case
  // An answer to one card is about that file only: no other files or earlier chat go with it.
  // It runs on its own, so you can answer or approve other cards while AI works on this one.
  if(answering)return await ask(task,{answer:text.trim(),...(extra as object)},answering.evidence?{evidence:answering.evidence,filename:answering.filename||'',mimeType:answering.mimeType||'',note:answering.userNote||'',sourceText:answering.sourceText,thread:answering.thread}:{evidence:'',filename:'',mimeType:'',thread:answering.thread},false,answering.id)
  if(busy.current)return undefined
  busy.current=true;setProcessing(true);setStage('Thinking')
  // Answers typed on a document card stay on the card; only the chat box talks in the chat.
  push({role:'user',content:text.trim()})
  try{
   return await ask(task,{related_sources:sources.current,...(extra&&typeof extra==='object'?extra:{})},undefined,true,'',true)
  }
  catch(e){push({role:'assistant',content:e instanceof Error?`Sorry, that failed: ${e.message}`:'Sorry, that failed.'});return undefined}
  finally{busy.current=false;setProcessing(false);setStage('')}
 }
 return <Context.Provider value={{messages,processing,stage,progress,failed,lastModel,upload,recheck,send,clearFailed:()=>setFailed([]),batch,clearBatch:()=>setBatch(null),stop:()=>{stopRef.current=true;setBatch(b=>b&&!b.done?{...b,stopping:true}:b)}}}>{children}</Context.Provider>
}
/** Fingerprint of the file's bytes: the same file uploaded twice is caught by code, not AI. */
async function hashFile(file:File){
 try{const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('')}
 catch{return ''}
}
/** What the AI decided a file is, in a few words. */
function describe(result:Record<string,unknown>):Partial<BatchFile>{
 const actions=Array.isArray(result.actions)?result.actions as {type:string;payload:Record<string,unknown>}[]:[]
 const doc=actions.find(a=>a.type==='document')?.payload
 const fields=(result.extracted_fields||{}) as Record<string,unknown>
 const kind=doc?String(doc.kind||'miscellaneous'):actions.some(a=>a.type==='schedule')?'recurring':actions.some(a=>a.type==='bank-import')?'bank-statement':actions.some(a=>a.type==='journal'&&a.payload.kind==='adjustment')?'adjustment':'question'
 const party=String(doc?.party||fields.party||''),amount=String(doc?.amount||fields.amount||'')
 const needs=Boolean(result.blocked)||(Array.isArray(result.missing_evidence)&&result.missing_evidence.length>0)||!actions.length
 const rows=actions.find(a=>a.type==='bank-import')?.payload.rows
 const warnings=Array.isArray(result.warnings)?result.warnings.length:0
 const detail=kind==='bank-statement'&&Array.isArray(rows)?[`${rows.length} lines`,/add up/i.test(String(result.message||''))?'Balanced ✓':'',warnings?`${warnings} line${warnings===1?'':'s'} to check`:''].filter(Boolean).join(' · '):[party,amount&&!isNaN(Number(amount))?`RM ${Number(amount).toLocaleString('en-MY',{minimumFractionDigits:2})}`:''].filter(Boolean).join(' · ')
 const date=String(doc?.date||fields.date||''),month=/^\d{4}-\d{2}/.test(date)?date.slice(0,7):undefined
 return {status:needs?'needs':'done',kind,month,detail:needs?(String(result.message||'').split(/(?<=\.)\s/)[0].slice(0,90)||'Needs a quick check'):detail||'Sorted'}
}
export function useProcessor(){const v=useContext(Context);if(!v)throw Error('ProcessorProvider is required');return v}
