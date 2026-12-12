import type {BookState,Document,JournalEntry} from '../bookkeeping/engine.mjs'
import {labelFor} from './docTypes'
import {readSection} from './clientSettings'

/**
 * Builds import files for each accounting software from approved documents and posted journals.
 * Xero columns follow its published CSV templates. Other layouts are best guesses until checked
 * with a test import (see workflow/exports/*.md), so `confirmed` is false for them.
 */
export type Row=Record<string,string|number>
export interface ExportFile{name:string;format:'csv'|'xlsx';columns:string[];rows:Row[];documentIds:string[];journalIds:string[]}
export interface ExportIssue{id:string;level:'block'|'warn';text:string}
export interface ExportPlan{files:ExportFile[];issues:ExportIssue[];newSuppliers:string[];newCustomers:string[];confirmed:boolean}

const purchaseKinds=['purchase-invoice','expense-receipt','purchase-credit','employee-claim']
const salesKinds=['sales-invoice','sales-credit']
const isPurchase=(k:string)=>purchaseKinds.includes(k)
const isSales=(k:string)=>salesKinds.includes(k)
const major=(n:number)=>(n/100).toFixed(2)
const dmy=(d:string)=>d?`${d.slice(8,10)}/${d.slice(5,7)}/${d.slice(0,4)}`:''

/** Reads "| Code | Name |" tables under ## Suppliers / ## Customers in the vendors context. */
export function partyList(vendors:string,heading:'Suppliers'|'Customers'|'Staff'|'Ignored names'){
 const out=new Map<string,string>()
 for(const line of readSection(vendors,heading).split(/\r?\n/)){
  const cells=line.split('|').map(c=>c.trim()).filter(Boolean)
  if(cells.length<2||/^-+$/.test(cells[0])||/^code$/i.test(cells[0]))continue
  out.set(cells[1].toLowerCase(),cells[0])
 }
 return out
}

interface Line{doc:Document;journal:JournalEntry;code:string;amount:number;description:string}
/** The non-control lines of a document's journal: what the expense or income went to. */
function bodyLines(state:BookState,doc:Document,journal:JournalEntry):Line[]{
 const control=new Set([state.controlAccounts?.customer,state.controlAccounts?.supplier,...Object.values(state.controlAccounts?.banks||{})].filter(Boolean) as string[])
 const sales=isSales(doc.kind)
 return journal.lines.filter(l=>!control.has(l.code)).map(l=>({doc,journal,code:l.code,amount:Math.abs(sales?l.credit-l.debit:l.debit-l.credit),description:journal.description||`${labelFor(doc.kind).replace(/s$/,'')} ${doc.reference}`}))
}

const file=(name:string,format:ExportFile['format'],columns:string[],rows:Row[],docs:Document[],journals:JournalEntry[]=[]):ExportFile=>({name,format,columns,rows,documentIds:docs.map(d=>d.id),journalIds:journals.map(j=>j.id)})

export function planExport(state:BookState,software:string,documentIds:string[],journalIds:string[],client='client'):ExportPlan{
 const issues:ExportIssue[]=[]
 const docs=state.documents.filter(d=>documentIds.includes(d.id))
 const journalFor=new Map(state.journals.filter(j=>j.sourceDocumentId).map(j=>[j.sourceDocumentId as string,j]))
 const extraJournals=state.journals.filter(j=>journalIds.includes(j.id))
 const suppliers=partyList(state.contexts.vendors,'Suppliers'),customers=partyList(state.contexts.vendors,'Customers')
 const newSuppliers=new Set<string>(),newCustomers=new Set<string>()
 const staff=partyList(state.contexts.vendors,'Staff'),ignored=partyList(state.contexts.vendors,'Ignored names')
 const code=(d:Document)=>{
  const key=d.party.toLowerCase(),skip=ignored.has(key)
  if(isSales(d.kind)||d.kind==='customer-receipt'||d.kind==='customer-refund'){const c=customers.get(key);if(!c&&!skip)newCustomers.add(d.party);return c||''}
  // Staff claims use the staff code when the person is on the staff list.
  const c=(/^employee-/.test(d.kind)?staff.get(key):undefined)||suppliers.get(key);if(!c&&!skip&&d.kind!=='miscellaneous')newSuppliers.add(d.party);return c||''
 }
 const ready:{doc:Document;journal:JournalEntry}[]=[]
 for(const d of docs){
  const j=journalFor.get(d.id)
  if(!j){issues.push({id:`nojournal-${d.id}`,level:'block',text:`${d.reference} (${d.party}) has no journal yet. Approve it with a journal in the Inbox first.`});continue}
  // Invoice-style files list only the non-control lines. If the receivable, payable or bank account
  // is not set in Client setup, that line slips in too and the document exports at double its amount.
  const lineFiles=['xero','quickbooks','sql-account','autocount'].includes(software)&&(isPurchase(d.kind)||isSales(d.kind))
  if(lineFiles){const sum=bodyLines(state,d,j).reduce((n,l)=>n+l.amount,0);if(sum!==d.amount){issues.push({id:`control-${d.id}`,level:'block',text:`${d.reference} (${d.party}) would export as ${major(sum)} instead of ${major(d.amount)}. Set the receivable, payable and bank accounts in Client setup, or fix its journal.`});continue}}
  ready.push({doc:d,journal:j})
 }
 const stamp=new Date().toISOString().slice(0,10)
 const base=`${client.replace(/[^\w-]+/g,'-')}_${stamp}`
 const byKind=(test:(k:string)=>boolean)=>ready.filter(r=>test(r.doc.kind))
 const files:ExportFile[]=[]
 const journalRows=(entries:JournalEntry[],naming:(j:JournalEntry)=>string)=>entries.flatMap(j=>j.lines.map(l=>({Date:j.date,Reference:j.reference,AccountCode:l.code,Description:naming(j),Debit:l.debit?major(l.debit):'',Credit:l.credit?major(l.credit):''})))
 const docName=(j:JournalEntry)=>{const d=state.documents.find(x=>x.id===j.sourceDocumentId);return d?`${d.party} ${d.reference}`:(j.description||j.evidence)}

 if(software==='xero'){
  const cols=['*ContactName','*InvoiceNumber','*InvoiceDate','*DueDate','*Description','*Quantity','*UnitAmount','*AccountCode','*TaxType']
  const inv=(rows:{doc:Document;journal:JournalEntry}[])=>rows.flatMap(({doc,journal})=>bodyLines(state,doc,journal).map(l=>({'*ContactName':doc.party,'*InvoiceNumber':doc.reference,'*InvoiceDate':dmy(doc.date),'*DueDate':dmy(doc.dueDate||doc.date),'*Description':l.description,'*Quantity':1,'*UnitAmount':major(l.amount),'*AccountCode':l.code,'*TaxType':'No Tax'})))
  const bills=byKind(k=>k==='purchase-invoice'||k==='expense-receipt'||k==='employee-claim'),sales=byKind(k=>k==='sales-invoice')
  const notes=byKind(k=>k==='purchase-credit'||k==='sales-credit'),rest=ready.filter(r=>!bills.includes(r)&&!sales.includes(r)&&!notes.includes(r))
  if(bills.length)files.push(file(`${base}_xero-bills.csv`,'csv',cols,inv(bills),bills.map(r=>r.doc)))
  if(sales.length)files.push(file(`${base}_xero-sales-invoices.csv`,'csv',cols,inv(sales),sales.map(r=>r.doc)))
  if(notes.length)files.push(file(`${base}_xero-credit-notes.csv`,'csv',cols,inv(notes),notes.map(r=>r.doc)))
  const manual=[...rest.map(r=>r.journal),...extraJournals]
  if(manual.length)files.push(file(`${base}_xero-manual-journals.csv`,'csv',['*Narration','*Date','Description','*AccountCode','*TaxRate','*Amount'],
   manual.flatMap(j=>j.lines.map(l=>({'*Narration':`${j.reference} ${docName(j)}`.trim(),'*Date':dmy(j.date),'Description':docName(j),'*AccountCode':l.code,'*TaxRate':'No Tax','*Amount':major(l.debit-l.credit)}))),rest.map(r=>r.doc),extraJournals))
 }else if(software==='quickbooks'){
  const bills=byKind(k=>isPurchase(k)&&k!=='purchase-credit'),sales=byKind(k=>k==='sales-invoice'),rest=ready.filter(r=>!bills.includes(r)&&!sales.includes(r))
  if(bills.length)files.push(file(`${base}_quickbooks-bills.csv`,'csv',['Bill No','Supplier','Bill Date','Due Date','Account','Line Amount','Memo'],
   bills.flatMap(({doc,journal})=>bodyLines(state,doc,journal).map(l=>({'Bill No':doc.reference,'Supplier':doc.party,'Bill Date':dmy(doc.date),'Due Date':dmy(doc.dueDate||doc.date),'Account':l.code,'Line Amount':major(l.amount),'Memo':l.description}))),bills.map(r=>r.doc)))
  if(sales.length)files.push(file(`${base}_quickbooks-invoices.csv`,'csv',['Invoice No','Customer','Invoice Date','Due Date','Account','Amount','Memo'],
   sales.flatMap(({doc,journal})=>bodyLines(state,doc,journal).map(l=>({'Invoice No':doc.reference,'Customer':doc.party,'Invoice Date':dmy(doc.date),'Due Date':dmy(doc.dueDate||doc.date),'Account':l.code,'Amount':major(l.amount),'Memo':l.description}))),sales.map(r=>r.doc)))
  const manual=[...rest.map(r=>r.journal),...extraJournals]
  if(manual.length)files.push(file(`${base}_quickbooks-journals.csv`,'csv',['Journal No','Journal Date','Account','Debits','Credits','Description','Name'],
   manual.flatMap(j=>j.lines.map(l=>({'Journal No':j.reference,'Journal Date':dmy(j.date),'Account':l.code,'Debits':l.debit?major(l.debit):'','Credits':l.credit?major(l.credit):'','Description':docName(j),'Name':state.documents.find(d=>d.id===j.sourceDocumentId)?.party||''}))),rest.map(r=>r.doc),extraJournals))
 }else if(software==='sql-account'||software==='autocount'){
  const tag=software==='sql-account'?'sql':'autocount'
  const kinds=[...new Set(ready.map(r=>r.doc.kind))].filter(k=>isPurchase(k)||isSales(k))
  for(const k of kinds){
   const group=byKind(x=>x===k)
   files.push(file(`${base}_${tag}-${k}.xlsx`,'xlsx',['DocNo','DocDate','PartyCode','PartyName','Description','AccountCode','Amount','TaxCode','DueDate'],
    group.flatMap(({doc,journal})=>bodyLines(state,doc,journal).map(l=>({DocNo:doc.reference,DocDate:dmy(doc.date),PartyCode:code(doc),PartyName:doc.party,Description:l.description,AccountCode:l.code,Amount:major(l.amount),TaxCode:'',DueDate:dmy(doc.dueDate||doc.date)}))),group.map(r=>r.doc)))
  }
  const rest=ready.filter(r=>!kinds.includes(r.doc.kind)),manual=[...rest.map(r=>r.journal),...extraJournals]
  if(manual.length)files.push(file(`${base}_${tag}-journal.xlsx`,'xlsx',['Date','Reference','AccountCode','Description','Debit','Credit'],journalRows(manual,docName),rest.map(r=>r.doc),extraJournals))
 }else{
  const all=[...ready.map(r=>r.journal),...extraJournals]
  if(all.length)files.push(file(`${base}_journal.xlsx`,'xlsx',['Date','Reference','AccountCode','Description','Debit','Credit'],journalRows(all,docName),ready.map(r=>r.doc),extraJournals))
  if(ready.length)issues.push({id:'journal-only',level:'warn',text:'Journal files update the ledger only. Supplier and customer balances in your software will not show these bills and invoices.'})
 }
 ready.forEach(({doc})=>code(doc))
 for(const s of newSuppliers)issues.push({id:`sup-${s}`,level:'warn',text:`${s} is not in the supplier list. Create it in your software first, or upload the latest supplier list.`})
 for(const c of newCustomers)issues.push({id:`cus-${c}`,level:'warn',text:`${c} is not in the customer list. Create it in your software first.`})
 return {files,issues,newSuppliers:[...newSuppliers],newCustomers:[...newCustomers],confirmed:false}
}

const csvCell=(v:string|number)=>{const s=String(v??'');return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}
export function toCsv(f:ExportFile){return [f.columns.map(csvCell).join(','),...f.rows.map(r=>f.columns.map(c=>csvCell(r[c]??'')).join(','))].join('\r\n')}

export async function toBlob(f:ExportFile):Promise<Blob>{
 if(f.format==='csv')return new Blob(['﻿'+toCsv(f)],{type:'text/csv;charset=utf-8'})
 const ExcelJS=(await import('exceljs')).default
 const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet('Import')
 ws.columns=f.columns.map(c=>({header:c,key:c,width:Math.max(12,c.length+4)}))
 for(const r of f.rows)ws.addRow(Object.fromEntries(f.columns.map(c=>[c,/Amount|Debit|Credit|UnitAmount/.test(c)&&r[c]!==''?Number(r[c]):r[c]])))
 ws.getRow(1).font={bold:true}
 const buf=await wb.xlsx.writeBuffer()
 return new Blob([buf],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
