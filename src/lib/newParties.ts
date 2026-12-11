import type {BookState} from '../bookkeeping/engine.mjs'
import {partyList} from './exporters'
import {partyTable} from './listImport'
import {readSection,writeSection} from './clientSettings'

export type PartyRole='Suppliers'|'Customers'|'Staff'
export interface NewParty{name:string;role:PartyRole;from:string}

const customerKinds=/^(sales-|customer-)/
const staffKinds=/^employee-/
const kindLabel=(k:string)=>k.replace(/-/g,' ')

/** Names on documents (approved or waiting) that are not yet in the supplier, customer or staff lists. */
export function findNewParties(state:BookState):NewParty[]{
 const v=state.contexts.vendors
 const known=new Set<string>(['Suppliers','Customers','Staff','Ignored names'].flatMap(h=>[...partyList(v,h as PartyRole).keys()]))
 const out=new Map<string,NewParty>()
 const add=(party:unknown,kind:unknown)=>{
  const name=String(party||'').replace(/\s+/g,' ').trim(),k=String(kind||'')
  if(!name||name.length<2||k==='miscellaneous'||!k||known.has(name.toLowerCase())||out.has(name.toLowerCase()))return
  out.set(name.toLowerCase(),{name,role:customerKinds.test(k)?'Customers':staffKinds.test(k)?'Staff':'Suppliers',from:kindLabel(k)})
 }
 for(const d of state.documents)if(d.status!=='rejected'&&!d.opening)add(d.party,d.kind)
 for(const c of state.cases)if(c.status==='pending')for(const a of c.actions)if(a.type==='document')add(a.payload.party,a.payload.kind)
 return [...out.values()]
}

/** Next free code like S001 / C001 / E001 in that list. */
export function nextCode(vendors:string,role:PartyRole,taken:string[]=[]){
 const prefix=role==='Suppliers'?'S':role==='Customers'?'C':'E'
 const codes=new Set([...partyList(vendors,role).values(),...taken])
 let n=partyList(vendors,role).size+1
 while(codes.has(`${prefix}${String(n).padStart(3,'0')}`))n++
 return `${prefix}${String(n).padStart(3,'0')}`
}

/** Adds rows to a list (Suppliers, Customers, Staff or Ignored names) and returns the new text. */
export function addParties(vendors:string,heading:PartyRole|'Ignored names',rows:{code:string;name:string}[]){
 const section=readSection(vendors,heading).trim()
 const lines=rows.map(r=>`| ${r.code.trim().replace(/\|/g,'/')} | ${r.name.replace(/\|/g,'/')} |`)
 return writeSection(vendors,heading,section?`${section}\n${lines.join('\n')}`:partyTable(rows))
}
