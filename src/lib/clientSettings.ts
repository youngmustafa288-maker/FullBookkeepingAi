/** Small helpers for settings stored inside the client's text profile (what the AI reads). */
export const softwares=[
 {id:'sql-account',name:'SQL Account',file:'Excel (.xlsx)'},
 {id:'autocount',name:'AutoCount',file:'Excel (.xlsx)'},
 {id:'xero',name:'Xero',file:'CSV'},
 {id:'quickbooks',name:'QuickBooks',file:'CSV'},
 {id:'bukku',name:'Bukku',file:'Excel (.xlsx)'},
 {id:'generic-journal',name:'Other software',file:'Journal file (.xlsx)'},
] as const
export type SoftwareId=typeof softwares[number]['id']
export const softwareName=(id:string)=>softwares.find(s=>s.id===id)?.name||'your accounting software'

export function readSetting(text:string,key:string){
 const line=text.split(/\r?\n/).find(l=>new RegExp(`^\\s*-?\\s*\`?${key}\`?\\s*:`,'i').test(l))
 return line?line.split(':').slice(1).join(':').replace(/`/g,'').trim().replace(/\s*\(.*\)$/,''):''
}
export function writeSetting(text:string,key:string,value:string){
 const lines=text.split(/\r?\n/),re=new RegExp(`^\\s*-?\\s*\`?${key}\`?\\s*:`,'i'),i=lines.findIndex(l=>re.test(l)),entry=`- \`${key}\`: ${value}`
 if(i>=0)lines[i]=entry;else lines.push(entry)
 return lines.join('\n').replace(/^\n+/,'')
}

/** Most rules a client can have, so the AI's instructions stay short. */
export const MAX_RULES=30

/** Rules live under a "## Rules" heading in the policies text, one bullet each. */
export function readRules(policies:string){
 const lines=policies.split(/\r?\n/),start=lines.findIndex(l=>/^##\s+Rules\b/i.test(l))
 if(start<0)return [] as string[]
 const out:string[]=[]
 for(const l of lines.slice(start+1)){if(/^#{1,2}\s/.test(l))break;const m=l.match(/^\s*-\s+(.*)$/);if(m&&m[1].trim())out.push(m[1].trim())}
 return out
}
export function writeRules(policies:string,rules:string[]){
 const lines=policies.split(/\r?\n/),start=lines.findIndex(l=>/^##\s+Rules\b/i.test(l))
 const block=['## Rules',...rules.map(r=>`- ${r}`)]
 if(start<0)return [...lines.filter((l,i)=>l.trim()||i<lines.length-1),'',...block].join('\n').replace(/^\n+/,'')
 let end=start+1;while(end<lines.length&&!/^#{1,2}\s/.test(lines[end]))end++
 return [...lines.slice(0,start),...block,'',...lines.slice(end)].join('\n').replace(/\n{3,}/g,'\n\n')
}

/** Replace or add a "## Heading" section in a text context. */
export function writeSection(text:string,heading:string,body:string){
 const lines=text.split(/\r?\n/),re=new RegExp(`^##\\s+${heading}\\b`,'i'),start=lines.findIndex(l=>re.test(l))
 const block=[`## ${heading}`,...body.split('\n')]
 if(start<0)return [text.trimEnd(),'',...block].join('\n').replace(/^\n+/,'')
 let end=start+1;while(end<lines.length&&!/^##\s/.test(lines[end]))end++
 return [...lines.slice(0,start),...block,'',...lines.slice(end)].join('\n').replace(/\n{3,}/g,'\n\n')
}
export function readSection(text:string,heading:string){
 const lines=text.split(/\r?\n/),re=new RegExp(`^##\\s+${heading}\\b`,'i'),start=lines.findIndex(l=>re.test(l))
 if(start<0)return ''
 let end=start+1;while(end<lines.length&&!/^##\s/.test(lines[end]))end++
 return lines.slice(start+1,end).join('\n').trim()
}

export const malaysiaToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
export const monthName=(ym:string)=>{const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-MY',{month:'long',year:'numeric',timeZone:'UTC'})}
export const rm=(minor:number,currency='MYR')=>`${currency==='MYR'?'RM':currency+' '}${(minor/100).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}`
