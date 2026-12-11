/**
 * Clients send documents from earlier months too. Each document keeps its own date; this flags dates
 * a person should look at: in a locked month, after today, or over a year old.
 */
const label=ym=>{const [y,m]=ym.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-MY',{month:'short',year:'numeric',timeZone:'UTC'})}

export function periodWarnings(actions,today,closedThrough){
 const out=new Set()
 const yearAgo=`${Number(today.slice(0,4))-1}${today.slice(4)}`
 for(const a of actions||[]){
  if(a?.type!=='document')continue
  const d=String(a.payload?.date||'')
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))continue
  if(closedThrough&&d<=closedThrough)out.add(`${label(d.slice(0,7))} is locked. Reopen it to add this.`)
  else if(d>today)out.add('Date is after today. Check the date.')
  else if(d<yearAgo)out.add('Over a year old. Check the date.')
 }
 return [...out]
}
