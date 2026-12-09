import type {ListKind} from './listImport'

/** Lists exported from the accounting software belong in Client setup, not the AI inbox. */
export type SetupKind=ListKind|'opening'
export function setupKindFromName(name:string):SetupKind|null{
 if(!/\.(xlsx|csv|txt)$/i.test(name))return null
 const n=name.toLowerCase()
 if(/opening|trial balance|\btb\b/.test(n))return 'opening'
 if(/chart|\bcoa\b|account list|accounts list|gl code|gl list|account maint/.test(n))return 'gl'
 if(/supplier|creditor|vendor/.test(n))return 'suppliers'
 if(/customer|debtor/.test(n))return 'customers'
 if(/tax code|tax list|sst code|\btax\b/.test(n))return 'tax'
 return null
}

/** Files waiting for Client setup, kept here so they survive the page switch. */
const pending:File[]=[]
export function queueSetupFiles(files:File[]){pending.push(...files);window.dispatchEvent(new Event('bookai:setup-files'))}
export function takeSetupFiles(){return pending.splice(0)}

/** Which Client setup row to open next time the page shows (e.g. 'rules' from the Inbox). */
let setupSection=''
export function openSetupSection(id:string){setupSection=id}
export function takeSetupSection(){const s=setupSection;setupSection='';return s||null}

/** Documents dropped anywhere wait in the Inbox so the user can add a note before AI reads them. */
const inboxPending:File[]=[]
export function queueInboxFiles(files:File[]){inboxPending.push(...files);window.dispatchEvent(new Event('bookai:inbox-files'))}
export function takeInboxFiles(){return inboxPending.splice(0)}

/** Splits dropped files: setup lists go to Client setup, the rest to the AI. */
export function routeFiles(input:FileList|File[],page:string,go:(p:'setup'|'inbox')=>void,upload:(files:File[])=>void){
 const files=Array.from(input)
 const setup=page==='setup'?files:files.filter(f=>setupKindFromName(f.name))
 const rest=page==='setup'?[]:files.filter(f=>!setupKindFromName(f.name))
 if(rest.length)upload(rest)
 if(setup.length){queueSetupFiles(setup);if(page!=='setup')go('setup')}
 else if(rest.length&&page!=='inbox'&&page!=='bank')go('inbox')
}
