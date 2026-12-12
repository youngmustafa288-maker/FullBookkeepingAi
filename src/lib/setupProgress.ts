import {parseChart} from '../bookkeeping/ledger.mjs'
import {readSection,readSetting} from './clientSettings'
import {partyList} from './exporters'
import {keyAccounts,readKeyAccounts} from './listImport'

/** The same four checks Client setup shows, read from the saved client setup. */
export function setupProgress(ctx:{profile:string;glCodes:string;vendors:string}){
 let gl=0
 try{gl=[...parseChart(ctx.glCodes).values()].filter(a=>a.active).length}catch{/* no chart yet */}
 const parties=partyList(ctx.vendors,'Suppliers').size+partyList(ctx.vendors,'Customers').size
 const keys=readKeyAccounts(ctx.glCodes)
 const steps=[
  {label:'Company details',ok:Boolean(readSetting(ctx.profile,'company')&&readSetting(ctx.profile,'accounting_software'))},
  {label:'Chart of accounts',ok:gl>0},
  {label:'Suppliers and customers',ok:parties>0},
  {label:'Key accounts',ok:Boolean(readSection(ctx.glCodes,'Key accounts'))&&keyAccounts.every(k=>!k.required||keys[k.id])},
 ]
 return {steps,done:steps.filter(s=>s.ok).length,ready:steps.every(s=>s.ok)}
}
