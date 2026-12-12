import type {BookState} from '../bookkeeping/engine.mjs'

const norm=(v:unknown)=>String(v??'').toLowerCase().replace(/[^a-z0-9]/g,'')
const cents=(v:unknown)=>{const n=Number(String(v??'').replace(/[^\d.-]/g,''));return Number.isFinite(n)&&n>0?Math.round(n*100):null}

/** The same document already in the books (or already waiting in the Inbox): same reference,
 *  same party and same amount. Checked by code, so a duplicate can be rejected without a person. */
export function findDuplicate(state:BookState,result:Record<string,unknown>,skipCaseId='',fileHash=''){
 // Same file bytes as a card that is waiting or already approved.
 if(fileHash){
  const same=state.cases.find(c=>c.id!==skipCaseId&&c.status!=='rejected'&&c.fields.fileHash===fileHash)
  if(same)return `same file as ${same.filename||'an earlier upload'} (${same.status==='pending'?'waiting in Needs you':'already in the books'})`
 }
 const actions=Array.isArray(result.actions)?result.actions as {type:string;payload:Record<string,unknown>}[]:[]
 const doc=actions.find(a=>a.type==='document')?.payload||{}
 const fields=(result.extracted_fields||{}) as Record<string,unknown>
 const ref=norm(doc.reference||fields.reference),party=norm(doc.party||fields.party||fields.vendor),amount=cents(doc.amount??fields.amount)
 if(ref.length<3||party.length<3||amount===null)return null
 const same=(r:unknown,p:unknown,a:number|null)=>norm(r)===ref&&a===amount&&(norm(p)===party||norm(p).startsWith(party)||party.startsWith(norm(p)))
 const inBooks=state.documents.find(d=>d.status!=='rejected'&&same(d.reference,d.party,d.amount))
 if(inBooks)return `${inBooks.reference} is already in the books`
 for(const c of state.cases){
  if(c.id===skipCaseId||c.status==='rejected')continue
  const p=c.actions.find(a=>a.type==='document')?.payload as Record<string,unknown>|undefined
  if(p&&same(p.reference,p.party,cents(p.amount)))return `${String(p.reference)} is ${c.status==='pending'?'already waiting in Needs you':'already in the books'}`
 }
 return null
}
