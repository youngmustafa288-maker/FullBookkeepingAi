import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newState,applyAction} from '../src/bookkeeping/engine.mjs'
let n=0
const party='Sinar Tegas Supplies Sdn Bhd'
function books(){
 let s=newState();const act=(type,payload,id=`a${++n}`)=>{s=applyAction(s,{id,type,payload},'Reviewer','2026-11-25T03:00:00Z');return id}
 const inv=(ref,amount,date)=>{const id=act('document',{kind:'purchase-invoice',reference:ref,party,amount,date,currency:'MYR',evidence:'file'});act('approve',{documentId:id});return id}
 return {get s(){return s},act,inv}
}
const creditCase=(extra={})=>({workflow:'purchase-expenses',evidence:'file',message:'Supplier credit note for return of damaged tiles. Refers to invoice ST-88390 which is in the books.',
 actions:[{type:'document',payload:{kind:'purchase-credit',reference:'CN-0091',party,amount:'154.00',date:'2026-11-20',currency:'MYR',note:'Refers to invoice ST-88390.',...extra}}]})

test('credit note links to the invoice named in the note when the supplier has several invoices',()=>{
 const b=books(),a=b.inv('ST-88213','2310','2026-11-02'),target=b.inv('ST-88390','3520','2026-11-16')
 b.act('stage-case',creditCase(),'case1')
 b.act('approve-case',{caseId:'case1'})
 const cn=b.s.documents.find(d=>d.reference==='CN-0091')
 assert.equal(cn.status,'approved');assert.equal(cn.originalId,target);assert.notEqual(cn.originalId,a)
})
test('credit note links when the AI gives the invoice number instead of the ID',()=>{
 const b=books();b.inv('ST-88213','2310','2026-11-02');const target=b.inv('ST-88390','3520','2026-11-16')
 b.act('stage-case',{...creditCase({originalId:'ST 88390',note:''}),message:''},'case2')
 b.act('approve-case',{caseId:'case2'})
 assert.equal(b.s.documents.find(d=>d.reference==='CN-0091').originalId,target)
})
test('a case staged before the invoice was approved still links at approval',()=>{
 const b=books();b.inv('ST-88213','2310','2026-11-02')
 b.act('stage-case',creditCase(),'case3')
 const target=b.inv('ST-88390','3520','2026-11-16')
 b.act('approve-case',{caseId:'case3'})
 assert.equal(b.s.documents.find(d=>d.reference==='CN-0091').originalId,target)
})
