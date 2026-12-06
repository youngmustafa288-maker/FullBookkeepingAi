import test from 'node:test'
import assert from 'node:assert/strict'
import {applyAction,newState} from '../src/bookkeeping/engine.mjs'
import {findMatch,paymentProposal,hasPendingProposal,nameScore} from '../src/bookkeeping/bankmatch.mjs'

const chart=`| Code | Name | Type | Active |
|---|---|---|---|
| 1000-000 | Bank Contoh - current account | Asset | yes |
| 1100-000 | Trade debtors | Asset | yes |
| 2100-000 | Trade creditors | Liability | yes |
| 4000-000 | Sales | Revenue | yes |
| 6100-000 | Rental | Expense | yes |`
let n=0
const act=(s,type,payload)=>applyAction(s,{id:`a${++n}`,type,payload},'tester','2026-12-06T00:00:00Z')
function booked(){
 let s=newState()
 s=act(s,'context',{slot:'glCodes',content:chart})
 // Rent bill with its journal, approved through a case like the Inbox does
 s=act(s,'stage-case',{workflow:'purchase-expenses',message:'Rent',evidence:'evidence://bookkeeping-evidence/x/rent.pdf',actions:[
  {type:'document',payload:{kind:'purchase-invoice',reference:'RENT-NOV',party:'Hartanah Seri Damai Sdn Bhd',date:'2026-11-01',amount:'3500.00',currency:'MYR',evidence:'evidence://bookkeeping-evidence/x/rent.pdf'}},
  {type:'journal',payload:{kind:'document',reference:'RENT-NOV',sourceDocumentId:'@0',date:'2026-11-01',currency:'MYR',evidence:'evidence://bookkeeping-evidence/x/rent.pdf',lines:[{code:'6100-000',debit:'3500.00'},{code:'2100-000',credit:'3500.00'}]}}]})
 const caseId=s.cases[0].id
 s=act(s,'approve-case',{caseId,reviewed:true})
 // Statement
 s=act(s,'bank-import',{account:'1000-000',currency:'MYR',opening:5000000,closing:4638000,rows:[
  {sourceId:'2026-11-05:1:-350000',date:'2026-11-05',amount:-350000,reference:'IBG DR HARTANAH SERI DAMAI'},
  {sourceId:'2026-11-10:1:-12000',date:'2026-11-10',amount:-12000,reference:'SERVICE CHARGE'}]})
 return s
}

test('party names are matched on their own words, not filler',()=>{
 assert.equal(nameScore('Hartanah Seri Damai Sdn Bhd','IBG DR HARTANAH SERI DAMAI'),3)
 assert.equal(nameScore('Kilang Sabun Harmoni Sdn Bhd','IBG DR PEMBEKAL PLASTIK MEGA'),0)
})

test('a bank line that pays an open bill becomes one approvable case: payment, allocation, journal and match',()=>{
 let s=booked()
 const [rent,fee]=s.bankRows
 const m=findMatch(s,rent);assert.equal(m.kind,'invoice');assert.equal(m.doc.reference,'RENT-NOV')
 assert.equal(findMatch(s,fee).kind,'none')
 const p=paymentProposal(s,rent,m.doc)
 assert.equal(p.blocked,false)
 s=act(s,'stage-case',{workflow:'bank-reconciliation',message:p.message,actions:p.actions,evidence:p.source.evidence,confidence:100})
 const c=s.cases.at(-1);assert.equal(c.blocked,false,c.proposalIssues.join(' '))
 assert.ok(hasPendingProposal(s,rent))
 s=act(s,'approve-case',{caseId:c.id,reviewed:true})
 assert.ok(s.matches.some(x=>x.bankId===rent.id),'bank line is matched')
 assert.equal(s.allocations.at(-1).amount,350000)
 assert.equal(s.documents.find(d=>d.reference==='RENT-NOV').status,'approved')
 // Once paid, the bill is no longer open, and the line is not offered again
 assert.equal(findMatch(s,rent).kind,'none')
})

test('an already recorded payment is matched directly',()=>{
 let s=booked()
 s=act(s,'document',{kind:'supplier-payment',reference:'PV-1',party:'Hartanah Seri Damai',date:'2026-11-04',amount:'3500.00',currency:'MYR',bankAccount:'1000-000',evidence:'e'})
 const id=s.documents.at(-1).id;s=act(s,'approve',{documentId:id})
 const m=findMatch(s,s.bankRows[0]);assert.equal(m.kind,'cash');assert.equal(m.doc.id,id)
 s=act(s,'bank-match',{bankId:s.bankRows[0].id,documentId:id,date:'2026-11-05',reviewNote:'Matched by amount, date and party name.'})
 assert.equal(s.matches.length,1)
})
