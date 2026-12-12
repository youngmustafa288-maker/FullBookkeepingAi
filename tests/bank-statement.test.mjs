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

test('reads the statement when OCR returns it as JSON',()=>{
 const json='```json\n'+JSON.stringify({bank:'Bank Contoh Berhad',account_number:'5123-0098-7765',opening_balance:'48,250.00',closing_balance:58350,transactions:[
  {date:'02/11/2026',description:'CASH WITHDRAWAL ATM PJ',debit:'500.00',credit:null,balance:'47,750.00'},
  {date:'03/11/2026',description:'IBG CR HOTEL SERI PANTAI SDN',debit:null,credit:8400,balance:56150},
  {date:'28/11/2026',description:'IBG DR PEMBEKAL PLASTIK MEGA',debit:null,credit:'2,200.00',balance:'58,350.00'}]})+'\n```'
 const r=parseStatement(json),plain=parseStatement(csv)
 assert.ok(r);assert.equal(r.opening,4825000);assert.equal(r.closing,5835000)
 assert.deepEqual(r.rows.map(x=>x.sourceId),plain.rows.map(x=>x.sourceId))
 assert.equal(r.accountNo,'5123-0098-7765');assert.equal(r.bank,'Bank Contoh Berhad')
 // Opening given as a row instead of a field
 const asRow=JSON.stringify({transactions:[{date:'01/11/2026',description:'OPENING BALANCE',balance:48250},{date:'02/11/2026',description:'ATM',debit:500,balance:47750},{date:'03/11/2026',description:'IBG CR',credit:8400,balance:56150}]})
 assert.deepEqual(parseStatement(asRow).rows.map(x=>x.amount),[-50000,840000])
})

test('reads Excel rows with whole-number amounts and ISO dates',()=>{
 const xlsx=['# Sheet: Nov','Date\tDescription\tDebit\tCredit\tBalance','2026-11-01\tOPENING BALANCE\t\t\t48250','2026-11-02\tCASH WITHDRAWAL ATM PJ\t500\t\t47750','2026-11-03\tIBG CR HOTEL SERI PANTAI SDN 1042\t\t8400\t56150','2026-11-28\tIBG DR PEMBEKAL PLASTIK MEGA\t\t2200\t58350'].join('\n')
 const r=parseStatement(xlsx),plain=parseStatement(csv)
 assert.ok(r);assert.deepEqual(r.rows.map(x=>x.sourceId),plain.rows.map(x=>x.sourceId))
 assert.equal(r.rows[1].reference,'IBG CR HOTEL SERI PANTAI SDN 1042')
 const csvInts=csv.replace(/(\d)\.00/g,'$1')
 assert.deepEqual(parseStatement(csvInts).rows.map(x=>x.amount),[-50000,840000,220000])
})

test('statements are filed by account number, then bank name, and never mixed into one account',async()=>{
 const {pickBankAccount}=await import('../server/bank-statement.mjs')
 const one=[{code:'1020',name:'Bank - Seri Murni current account',type:'Asset'}]
 const many=[{code:'1020',name:'Bank - Maybank 5140-7766-0021',type:'Asset'},{code:'1021',name:'Bank - Maybank 5140-9999-1234',type:'Asset'},{code:'1030',name:'Bank - CIMB current',type:'Asset'}]
 assert.equal(pickBankAccount(one,'Bank Seri Murni Berhad','5140-7766-0021').code,'1020')
 assert.match(pickBankAccount(one,'Other Bank','5140-0000-1111',{'1020':['5140-7766-0021']}).problem,/already has statements/)
 assert.equal(pickBankAccount(many,'Maybank','5140-9999-1234').code,'1021')
 assert.equal(pickBankAccount(many,'CIMB Bank Berhad','8000123').code,'1030')
 assert.match(pickBankAccount(many,'Maybank','').problem,/doesn't match one bank account/)
})

test('proposed amounts and references must be on the document',async()=>{
 const {sourceWarnings}=await import('../server/source-check.mjs')
 const coffee='KOPI PAGI CAFE SS15 17/12/2026 Bill # A-2291 2 x Latte 18.00 1 x Kaya toast 5.40 TOTAL RM 23.40 Paid: CASH'
 assert.deepEqual(sourceWarnings([{type:'document',payload:{amount:'23.40',reference:'A-2291'}}],coffee),[])
 assert.equal(sourceWarnings([{type:'document',payload:{amount:'2340',reference:'INV-1088'}}],coffee).length,2)
 assert.deepEqual(sourceWarnings([{type:'document',payload:{amount:'8400',reference:'INV-1088'}}],'Full payment for invoice INV-1088 Amount paid 8,400.00'),[])
 assert.deepEqual(sourceWarnings([{type:'document',payload:{amount:'23.4',reference:'A-2291'}}],'{"total": 23.4, "reference": "A-2291", "merchant": "KOPI PAGI"}'),[])
})

test('reads Maybank statements that say BEGINNING BALANCE and ENDING BALANCE',()=>{
 const text=`Maybank Islamic Berhad
ACCOUNT NUMBER : 5640-8821-3349
ENTRY DATE  TRANSACTION DESCRIPTION  TRANSACTION AMOUNT  STATEMENT BALANCE
            BEGINNING BALANCE                                    15,420.00
 02/10/26   DUITNOW QR SETTLEMENT - POS W1 [POS-1002]  3,680.50+  19,100.50
 03/10/26   IBG TRF - XYZ FRESH SUPPLY SDN BHD [INV-88412]  418.60-  18,681.90
            ENDING BALANCE :                                     18,681.90`
 const s=parseStatement(text)
 assert.ok(s)
 assert.equal(s.opening,1542000);assert.equal(s.closing,1868190)
 assert.deepEqual(s.rows.map(r=>r.amount),[368050,-41860])
 assert.equal(s.accountNo,'5640-8821-3349')
})
