import test from 'node:test'
import assert from 'node:assert/strict'
import {parseStatement,bankGlCode} from '../server/bank-statement.mjs'

const csv=`Date,Description,Debit,Credit,Balance
01/11/2026,OPENING BALANCE,,,48250.00
02/11/2026,CASH WITHDRAWAL ATM PJ,500.00,,47750.00
03/11/2026,IBG CR HOTEL SERI PANTAI SDN,,8400.00,56150.00
28/11/2026,IBG DR PEMBEKAL PLASTIK MEGA,,2200.00,58350.00`
const pdf=`Bank Contoh Berhad      STATEMENT
Account: 5123-0098-7765
01/11/2026 OPENING BALANCE 48,250.00
02/11/2026 CASH WITHDRAWAL ATM PJ 500.00 47,750.00
03/11/2026 IBG CR HOTEL SERI PANTAI SDN 8,400.00 56,150.00
28/11/2026 IBG DR PEMBEKAL PLASTIK MEGA 2,200.00 58,350.00
CLOSING BALANCE 58,350.00`

test('reads a bank statement from CSV and PDF text the same way, with signs from the running balance',()=>{
 const a=parseStatement(csv),b=parseStatement(pdf)
 assert.equal(a.rows.length,3);assert.equal(a.opening,4825000);assert.equal(a.closing,5835000)
 assert.deepEqual(a.rows.map(r=>r.amount),[-50000,840000,220000])
 assert.deepEqual(a.rows.map(r=>r.sourceId),b.rows.map(r=>r.sourceId),'same IDs so a second upload is caught as a duplicate')
 assert.equal(b.accountNo,'5123-0098-7765');assert.equal(b.bank,'Bank Contoh Berhad')
 assert.equal(a.warnings.length,1,'a DR line that brought money in is flagged')
})
test('refuses a statement that does not add up, so AI or a person checks it',()=>{
 assert.equal(parseStatement(pdf.replace('CLOSING BALANCE 58,350.00','CLOSING BALANCE 58,000.00')),null)
 assert.equal(parseStatement(csv.replace('47750.00','47700.00')),null)
 assert.equal(parseStatement('Invoice INV-1 total 100.00'),null)
})
test('picks the chart bank account',()=>{
 const chart=[{code:'1000-000',name:'Bank Contoh - current account',type:'Asset'},{code:'1010-000',name:'Petty cash',type:'Asset'}]
 assert.equal(bankGlCode(chart,'Bank Contoh Berhad'),'1000-000')
 assert.equal(bankGlCode([...chart,{code:'1020-000',name:'Maybank current account',type:'Asset'}],'Bank Contoh Berhad'),'1000-000')
 assert.equal(bankGlCode([...chart,{code:'1020-000',name:'Maybank current account',type:'Asset'}],''),'')
})
