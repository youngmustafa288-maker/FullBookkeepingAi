import type {ReviewCase,Document} from '../bookkeeping/engine.mjs'
import type {WorkflowId} from '../types'

/** Plain names for document kinds, used for filters, folders and export files. */
export const kindLabels:Record<string,string>={
 'purchase-invoice':'Supplier bills',
 'expense-receipt':'Cash purchases',
 'purchase-credit':'Supplier credit notes',
 'supplier-payment':'Supplier payments',
 'supplier-refund':'Supplier refunds',
 'sales-invoice':'Sales invoices',
 'sales-credit':'Customer credit notes',
 'customer-receipt':'Payments received',
 'customer-refund':'Customer refunds',
 'employee-claim':'Staff claims',
 'employee-reimbursement':'Staff reimbursements',
 'miscellaneous':'Bank fees and other',
}
export const singular:Record<string,string>={
 'purchase-invoice':'Supplier bill','expense-receipt':'Cash purchase','purchase-credit':'Supplier credit note','supplier-payment':'Supplier payment','supplier-refund':'Supplier refund',
 'sales-invoice':'Sales invoice','sales-credit':'Customer credit note','customer-receipt':'Payment received','customer-refund':'Customer refund',
 'employee-claim':'Staff claim','employee-reimbursement':'Staff reimbursement','miscellaneous':'Bank fee or other',
}
export const kindOrder=Object.keys(kindLabels)

export function caseKind(c:ReviewCase):string{
 const doc=c.actions.find(a=>a.type==='document')
 if(doc)return String(doc.payload.kind||'miscellaneous')
 if(c.actions.some(a=>a.type==='journal'&&a.payload.kind==='adjustment'))return 'adjustment'
 if(c.actions.some(a=>a.type==='schedule'))return 'recurring'
 if(c.actions.some(a=>a.type==='bank-import'))return 'bank-statement'
 if(c.actions.some(a=>a.type==='allocate'||a.type==='unallocate'))return 'matching'
 if(c.actions.some(a=>a.type==='bank-match'))return 'bank-matching'
 return 'question'
}
export const extraLabels:Record<string,string>={adjustment:'Month-end adjustments',recurring:'Recurring entries','bank-statement':'Bank statements',matching:'Payment matching','bank-matching':'Bank matching',question:'Questions'}
export const labelFor=(kind:string)=>kindLabels[kind]||extraLabels[kind]||'Other'
export const singularFor=(kind:string)=>singular[kind]||(extraLabels[kind]?extraLabels[kind].replace(/s$/,''):'Document')

/** Which old workflow bucket a proposal belongs to (kept for the review drawer and close checks). */
export function workflowFromResult(result:Record<string,unknown>):WorkflowId{
 const actions=Array.isArray(result.actions)?result.actions as {type:string;payload:Record<string,unknown>}[]:[]
 if(actions.some(a=>a.type==='bank-import'||a.type==='bank-match'))return 'bank-reconciliation'
 const kind=String(actions.find(a=>a.type==='document')?.payload.kind||'')
 const category=String(actions.find(a=>a.type==='document')?.payload.category||'')
 if(/payroll|salary|epf|socso|eis|pcb/i.test(category))return 'payroll-inputs'
 if(['employee-claim','employee-reimbursement'].includes(kind))return 'claims-petty-cash'
 if(['sales-invoice','customer-receipt','sales-credit','customer-refund'].includes(kind))return 'sales-collections'
 return 'purchase-expenses'
}

/** A tidy file name: date_party_reference.ext */
export function fileNameFor(d:{date:string;party:string;reference:string},original:string){
 const clean=(s:string)=>s.normalize('NFKD').replace(/[^\w\s-]/g,'').trim().replace(/\s+/g,'-').slice(0,40)||'x'
 const ext=(original.split('.').pop()||'').toLowerCase()
 return `${d.date||'undated'}_${clean(d.party)}_${clean(d.reference)}${/^(pdf|jpe?g|png|webp|csv|xlsx|txt)$/.test(ext)?'.'+ext:''}`
}
export function originalName(evidence:string){return evidence.split('/').pop()||evidence||'document'}
export const isDocument=(d:Document)=>d.status!=='rejected'
