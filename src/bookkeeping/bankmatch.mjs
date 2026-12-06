import {openAmount} from './engine.mjs'

/**
 * Finds what one bank line is, by code (no AI):
 *  - 'cash'    an approved receipt/payment already recorded: same account, exact amount, close date, party named in the line
 *  - 'invoice' an approved open bill/invoice/claim with that exact open amount, party named in the line: propose the payment
 *  - 'none'    nothing certain; a person decides
 * Only one candidate counts as a match. Two or more stay with the person.
 */
const cashKinds=['customer-receipt','supplier-payment','expense-receipt','employee-reimbursement','customer-refund','supplier-refund','miscellaneous']
const filler=new Set(['sdn','bhd','berhad','enterprise','trading','company','the','and','plt','ltd','limited','services','service','co'])
export const words=s=>String(s||'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(w=>w.length>=4&&!filler.has(w))
/** How many of the party's own words appear in the bank line (0 = none). */
export function nameScore(party,text){const t=new Set(words(text));return words(party).filter(w=>t.has(w)).length}
const days=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000

export function findMatch(state,row){
 const used=new Set((state.matches||[]).map(m=>m.documentId))
 const cash=state.documents.filter(d=>d.status==='approved'&&cashKinds.includes(d.kind)&&!used.has(d.id)&&d.bankAccount===row.account&&d.currency===row.currency&&(d.direction==='out'?-d.amount:d.amount)===row.amount&&days(d.date,row.date)>=-3&&days(d.date,row.date)<=10)
 const named=cash.filter(d=>nameScore(d.party,row.reference)>0)
 if(named.length===1)return {kind:'cash',doc:named[0]}
 if(named.length>1)return {kind:'none',reason:`${named.length} recorded payments match`}

 const out=row.amount<0,amount=Math.abs(row.amount)
 const invoiceKinds=out?['purchase-invoice','employee-claim']:['sales-invoice']
 const open=state.documents.filter(d=>d.status==='approved'&&invoiceKinds.includes(d.kind)&&d.currency===row.currency&&d.date<=row.date&&openAmount(state,d.id)===amount&&nameScore(d.party,row.reference)>0)
 if(open.length===1)return {kind:'invoice',doc:open[0]}
 if(open.length>1)return {kind:'none',reason:`${open.length} open ${out?'bills':'invoices'} have this amount`}
 return {kind:'none',reason:'No recorded payment or open invoice matches'}
}

/** The control account an invoice was booked to (creditors, debtors or staff claims), from its own approved journal. */
function controlCode(state,invoice){
 const j=(state.journals||[]).find(j=>j.sourceDocumentId===invoice.id)
 if(!j)return ''
 const line=invoice.kind==='sales-invoice'?j.lines.find(l=>l.debit>0):j.lines.find(l=>l.credit>0&&['Liability'].includes(l.type))||j.lines.find(l=>l.credit>0)
 return line?.code||''
}

/** A ready-to-review proposal: payment record + allocation to the invoice + journal + bank match, in one case. */
export function paymentProposal(state,row,invoice){
 const kind=invoice.kind==='sales-invoice'?'customer-receipt':invoice.kind==='employee-claim'?'employee-reimbursement':'supplier-payment'
 const amount=(Math.abs(row.amount)/100).toFixed(2)
 const statementCase=String(row.statementId||'').split(':action:')[0]
 const evidence=state.cases.find(c=>c.id===statementCase)?.evidence||invoice.evidence
 const reference=`BANK-${row.date}-${row.sourceId.split(':')[1]||'1'}`
 const control=controlCode(state,invoice)
 const lines=kind==='customer-receipt'?[{code:row.account,debit:amount},{code:control,credit:amount}]:[{code:control,debit:amount},{code:row.account,credit:amount}]
 const actions=[
  {type:'document',payload:{kind,reference,party:invoice.party,date:row.date,amount,currency:row.currency,bankAccount:row.account,evidence,note:`Bank: ${row.reference}`}},
  {type:'allocate',payload:{invoiceId:invoice.id,paymentId:'@0',amount,date:row.date}},
  ...(control?[{type:'journal',payload:{kind:'document',reference,sourceDocumentId:'@0',date:row.date,currency:row.currency,evidence,description:`Payment for ${invoice.reference}`,lines}}]:[]),
  {type:'bank-match',payload:{bankId:row.id,documentId:'@0',date:row.date,reviewNote:`Bank line names ${invoice.party} and pays ${invoice.reference} in full.`}},
 ]
 const label=kind==='customer-receipt'?'Payment received':kind==='employee-reimbursement'?'Staff claim paid':'Supplier payment'
 return {
  message:`${label} from bank line "${row.reference}". Pays ${invoice.reference} in full.${control?'':'\n1. Which account was the invoice booked to?'}`,
  extracted_fields:{party:invoice.party,reference,date:row.date,amount,currency:row.currency,bankAccount:row.account},
  confidence:control?1:0.5,warnings:[],missing_evidence:control?[]:['Control account not found'],blocked:!control,actions,
  source:{evidence,filename:`Bank line ${row.date} ${row.reference}`.slice(0,120),mimeType:''},
 }
}

/** True when a proposal for this bank line is already waiting in the Inbox. */
export function hasPendingProposal(state,row){
 return state.cases.some(c=>c.status==='pending'&&c.actions.some(a=>a.type==='bank-match'&&a.payload.bankId===row.id))
}
