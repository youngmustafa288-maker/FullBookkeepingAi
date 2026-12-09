import {test} from 'node:test'
import assert from 'node:assert/strict'
import {newState,applyAction} from '../src/bookkeeping/engine.mjs'
let n=0
function books(rowDate='2026-11-04'){
 let s=newState();const act=(type,payload,id=`b${++n}`)=>{s=applyAction(s,{id,type,payload},'Reviewer','2026-11-25T03:00:00Z');return id}
 act('bank-import',{account:'1000',currency:'MYR',opening:100000,closing:93640,rows:[{date:rowDate,amount:-6360,sourceId:'r1',reference:'POS STESEN MINYAK KILAT'}]},'st')
 return {get s(){return s},act}
}
const petrol=bankId=>({workflow:'receipt',evidence:'file',message:'Fuel receipt.',actions:[
 {type:'document',payload:{kind:'expense-receipt',reference:'52445',party:'STESEN MINYAK KILAT',amount:'63.60',date:'2026-11-04',currency:'MYR',bankAccount:'1000'}},
 {type:'bank-match',payload:{bankId,documentId:'@0',date:'2026-11-04'}}]})
test('card approval matches a card payment to its bank line without asking for a reason',()=>{
 const b=books();b.act('stage-case',petrol('st-0'),'c1');b.act('approve-case',{caseId:'c1'})
 assert.equal(b.s.matches.length,1);assert.match(b.s.matches[0].reviewNote,/Approved from card/)
})
test('a bank line far from the receipt date does not block the receipt',()=>{
 const b=books('2026-11-20');b.act('stage-case',petrol('st-0'),'c2');b.act('approve-case',{caseId:'c2'})
 assert.equal(b.s.documents[0].status,'approved');assert.equal(b.s.matches.length,0);assert.match(b.s.cases[0].unallocated[0],/Bank line not matched/)
})
